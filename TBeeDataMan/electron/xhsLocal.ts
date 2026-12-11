import { randomUUID } from 'crypto';
import axios from 'axios';
import { xhsAll, xhsGet, xhsRun } from './xhsStore';
import { collectWindow, fetchNoteContent, fetchNoteDetail, requestStop, resetStop, stopRequested } from './xhsCollector';
import { beijingIso } from './xhsDates';

type Row = Record<string, unknown>;

function json(value: unknown, fallback: unknown = {}): any {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch { return fallback; }
  }
  return value;
}

function iso(value: unknown): string | undefined {
  return value ? String(value).slice(0, 19).replace(' ', 'T') : undefined;
}

function mapPost(row: Row): Row {
  const extra = json(row.extra);
  const groupIds = xhsAll<Row>('select group_id from post_groups where post_id = ?', [row.id]).map((item) => Number(item.group_id));
  const groups = groupIds.map((groupId) =>
    xhsGet<Row>('select name from monitor_groups where id = ?', [groupId], 'config')?.name,
  ).filter(Boolean) as string[];
  return {
    id: row.id,
    note_id: row.note_id,
    title: row.title || '',
    content: row.content || '',
    author: row.author || '',
    author_id: extra.user_id || '',
    url: row.url || '',
    publish_at: iso(row.publish_at),
    publish_date: extra.publish_date,
    publish_time_end: extra.publish_time_end,
    publish_time_known: extra.publish_time_known,
    collected_at: iso(row.collected_at),
    keyword: row.keyword,
    projects: groups,
    sentiment: row.sentiment_label,
    followup: xhsGet<Row>('select status from note_followups where post_id = ?', [row.id])?.status || 'pending',
    comments: row.comments || 0,
    comments_preview: extra.comments_preview || [],
    comments_synced_count: extra.comment_count_synced,
    comments_synced_at: extra.comments_synced_at,
    ai_review: extra.ai_review,
    image_urls: extra.image_urls || [],
    extra: { image_urls: extra.image_urls || [], comments_preview: extra.comments_preview || [] },
  };
}

function dashboard(payload: Record<string, unknown>): unknown {
  const hours = Number(payload.hours || 24);
  const groups = xhsAll<Row>('select id, name from monitor_groups where enabled = 1 order by id', [], 'config');
  const projects = groups.map((group) => {
    const rows = xhsAll<Row>(
      `select p.publish_at, p.sentiment_label, p.id from posts p
       left join post_groups pg on pg.post_id = p.id
       where (pg.group_id = ? or p.keyword = ?) and p.publish_at >= datetime('now', ?)`,
      [group.id, group.name, `-${hours} hours`],
    );
    const counts = (list: Row[]) => ({
      total: list.length,
      negative: list.filter((row) => row.sentiment_label === 'negative').length,
      unhandled: list.filter((row) => row.sentiment_label === 'negative').length,
    });
    const buckets = 6;
    const width = hours * 60 * 60 * 1000 / buckets;
    const now = Date.now();
    const trend = Array.from({ length: buckets }, (_, index) => {
      const start = now - hours * 60 * 60 * 1000 + index * width;
      const end = start + width;
      const inBucket = rows.filter((row) => {
        const time = Date.parse(String(row.publish_at || '').replace(' ', 'T'));
        return time >= start && time < end;
      });
      return {
        start: new Date(start).toISOString(), end: new Date(end).toISOString(),
        count: inBucket.length,
        negative: inBucket.filter((row) => row.sentiment_label === 'negative').length,
      };
    });
    return { name: group.name, recent: counts(rows), lifetime: counts(rows), trend };
  });
  const latest = json(xhsGet<Row>('select snapshot from collection_runs order by started_at desc limit 1')?.snapshot, null);
  const pending = xhsAll<Row>("select count(*) n from collection_candidates where verdict = 'pending'")[0]?.n || 0;
  const priority = xhsGet<Row>(`select * from posts where sentiment_label = 'negative' order by publish_at desc limit 1`);
  return {
    projects,
    latest: latest || undefined,
    running: false,
    pending: Number(pending),
    priority: priority ? mapPost(priority) : undefined,
  };
}

function notes(payload: Record<string, unknown>): unknown {
  const limit = Math.min(Number(payload.limit || 50), 200);
  const offset = Math.max(Number(payload.offset || 0), 0);
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (payload.sentiment) { conditions.push('sentiment_label = ?'); params.push(payload.sentiment); }
  if (payload.project) {
    const group = xhsGet<Row>('select id from monitor_groups where name = ?', [payload.project], 'config');
    conditions.push('id in (select post_id from post_groups where group_id = ?)');
    params.push(group?.id ?? -1);
  }
  const where = conditions.length ? `where ${conditions.join(' and ')}` : '';
  const total = Number(xhsGet<Row>(`select count(*) n from posts ${where}`, params)?.n || 0);
  const rows = xhsAll<Row>(`select * from posts ${where} order by publish_at desc, id desc limit ? offset ?`, [...params, limit, offset]);
  return { total, items: rows.map(mapPost) };
}

function review(payload: Record<string, unknown>): unknown {
  const limit = Math.min(Number(payload.limit || 50), 100);
  const offset = Math.max(Number(payload.offset || 0), 0);
  const verdict = String(payload.verdict || 'pending');
  const conditions = ['c.verdict = ?'];
  const params: unknown[] = [verdict];
  if (payload.project) {
    const group = xhsGet<Row>('select id from monitor_groups where name = ?', [payload.project], 'config');
    conditions.push('c.group_id = ?');
    params.push(group?.id ?? -1);
  }
  if (payload.run_id) {
    conditions.push('c.run_id = ?');
    params.push(payload.run_id);
  }
  const where = conditions.join(' and ');
  const total = Number(xhsGet<Row>(`select count(*) n from collection_candidates c where ${where}`, params)?.n || 0);
  const rows = xhsAll<Row>(
    `select c.*, r.started_at run_started from collection_candidates c
     left join collection_runs r on r.id = c.run_id
     where ${where} order by r.started_at, c.id limit ? offset ?`,
    [...params, limit, offset],
  );
  const items = rows.map((row) => {
    const data = json(row.payload);
    const guidance = json(row.guidance);
    return {
      ...data,
      id: row.id,
      run_id: row.run_id,
      note_id: row.note_id,
      keyword: row.keyword,
      review_kind: 'candidate',
      sentiment: guidance.sentiment,
      guidance,
      ai_review: guidance.ai_review,
      projects: row.group_id ? [xhsGet<Row>('select name from monitor_groups where id = ?', [row.group_id], 'config')?.name].filter(Boolean) : [],
      publish_date: data.extra?.publish_date,
      publish_time_end: data.extra?.publish_time_end,
      publish_time_known: data.extra?.publish_time_known,
      collected_at: iso(row.run_started),
    };
  });
  return { total, items };
}

function history(payload: Record<string, unknown>): unknown {
  const limit = Math.min(Number(payload.limit || 50), 100);
  const rows = xhsAll<Row>('select id, snapshot from collection_runs order by started_at desc limit ?', [limit]);
  return { items: rows.map((row) => ({ id: row.id, ...json(row.snapshot) })) };
}

function run(payload: Record<string, unknown>): unknown {
  const id = String(payload.runId || '');
  const row = xhsGet<Row>('select snapshot from collection_runs where id = ?', [id]);
  if (!row) throw new Error('采集记录不存在');
  return json(row.snapshot);
}

function projectOf(word: string): string {
  if (word.includes('鹅创营')) return '鹅创营';
  if (word.includes('空间站')) return '未来信号空间站';
  return word.split(/\s+/)[0] || word;
}

function keywords(): unknown {
  const rows = xhsAll<Row>(
    `select w.word, w.enabled, w.trusted from group_keywords w
     join monitor_groups g on g.id = w.group_id
     where g.enabled = 1 and w.kind != 'exclude' order by g.id, w.id`,
    [], 'config',
  );
  const merged: Record<string, boolean> = {};
  const trustedMap: Record<string, boolean> = {};
  for (const row of rows) {
    const word = String(row.word || '').trim();
    if (!word) continue;
    merged[word] = (merged[word] || false) || Boolean(row.enabled);
    trustedMap[word] = row.trusted === undefined || row.trusted === null ? true : Boolean(row.trusted);
  }
  return {
    items: Object.entries(merged).map(([word, enabled]) => ({
      word, enabled, trusted: trustedMap[word] ?? true, project: projectOf(word),
    })),
  };
}

function accounts(): unknown {
  return xhsAll<Row>(
    `select a.user_id id, a.name, a.enabled, g.name project from official_accounts a
     join monitor_groups g on g.id = a.group_id order by g.name, a.name`,
    [], 'config',
  ).map((row) => ({ ...row, profile: `https://www.xiaohongshu.com/user/profile/${row.id}` }));
}

function detail(payload: Record<string, unknown>): unknown {
  const row = xhsGet<Row>('select * from posts where id = ?', [payload.id]);
  if (!row) throw new Error('笔记不存在');
  return mapPost(row);
}

export async function localCollect(payload: Record<string, unknown>): Promise<{ id: string }> {
  resetStop();
  const runId = randomUUID().replace(/-/g, '');
  const now = new Date();
  const startIso = beijingIso(now);
  const backfill = payload.mode === 'backfill';
  const days = backfill ? Number(payload.days || 7) : 1;
  const sinceIso = beijingIso(now.getTime() - days * 86400000);
  const limit = Math.min(Number(payload.limit || 30), 100);
  const rawLimit = Math.max(limit * 3, 60);

  const keywordRows = xhsAll<Row>(
    `select g.id group_id, g.name group_name, w.word, w.trusted from group_keywords w
     join monitor_groups g on g.id = w.group_id
     where g.enabled = 1 and w.enabled = 1 and w.kind != 'exclude' order by g.id, w.id`,
    [], 'config',
  );
  const terms: { group_id: number; group_name: string; word: string; trusted: boolean }[] = [];
  const seenTerms = new Set<string>();
  for (const row of keywordRows) {
    const key = `${row.group_id}:${row.word}`;
    if (seenTerms.has(key)) continue;
    seenTerms.add(key);
    terms.push({
      group_id: Number(row.group_id), group_name: String(row.group_name), word: String(row.word),
      trusted: row.trusted === undefined || row.trusted === null ? true : Boolean(row.trusted),
    });
  }

  const coverage: { project: string; term: string; since: string; until: string; state: string; reason?: string }[] = terms.map((term) => ({
    project: term.group_name, term: term.word, since: sinceIso, until: startIso, state: 'pending',
  }));
  const snapshot: Record<string, unknown> = {
    id: runId, state: 'running', phase: 'collecting', started_at: startIso, range: '本机采集',
    trigger: 'manual', since: sinceIso, until: startIso, coverage, candidates: 0, new_candidates: 0, errors: [],
  };
  xhsRun('insert into collection_runs (id, started_at, snapshot) values (?, ?, ?)', [runId, startIso, JSON.stringify(snapshot)]);

  let candidates = 0;
  const errors: string[] = [];
  const skipped: string[] = [];
  for (const term of terms) {
    if (stopRequested()) {
      const pending = coverage.find((item) => item.term === term.word && item.project === term.group_name && item.state === 'pending');
      if (pending) pending.state = 'interrupted';
      continue;
    }
    try {
      const scope = `group:${term.group_id}`;
      const cursor = xhsGet<Row>('select publish_at from collection_cursors where scope = ? and term = ?', [scope, term.word]);
      const termSince = backfill
        ? new Date(now.getTime() - days * 86400000)
        : cursor?.publish_at
          ? new Date(Date.parse(String(cursor.publish_at)) - 60 * 60000)
          : new Date(now.getTime() - 86400000);
      const termSinceIso = beijingIso(termSince);
      const entryForRange = coverage.find((item) => item.term === term.word && item.project === term.group_name);
      if (entryForRange) entryForRange.since = termSinceIso;
      const rules = xhsAll<Row>('select word, kind, enabled from group_keywords where group_id = ?', [term.group_id], 'config');
      const coreWords = rules.filter((row) => row.kind === 'core' && row.enabled).map((row) => String(row.word).trim()).filter(Boolean);
      const searchWords = rules.filter((row) => row.kind === 'query' && row.enabled).map((row) => String(row.word).trim()).filter(Boolean);
      const excludeWords = rules.filter((row) => row.kind === 'exclude' && row.enabled).map((row) => String(row.word).trim()).filter(Boolean);
      const matches = (post: { title: string; content: string; author: string }, trusted: boolean): boolean => {
        const text = `${post.title} ${post.content} ${post.author}`;
        if (excludeWords.some((word) => text.includes(word))) return false;
        if (trusted) return true;
        return coreWords.some((word) => text.includes(word)) || searchWords.some((word) => text.includes(word));
      };

      const result = await collectWindow(term.word, termSince, rawLimit);
      for (const post of result.posts) {
        if (candidates >= limit) break;
        if (!matches(post, term.trusted)) {
          if (!term.trusted) {
            try {
              const detail = await fetchNoteContent(post.url);
              post.title = detail.title || post.title;
              post.content = detail.content || post.content;
            } catch { /* 详情读取失败时按搜索卡片判断 */ }
          }
          if (!matches(post, term.trusted)) {
            const reason = `跳过 ${post.note_id} ${post.title.slice(0, 20)}：${term.trusted ? '命中排除词' : '搜索结果不可信，未命中关键词'}`;
            skipped.push(reason); console.log('[xhs]', reason);
            continue;
          }
        }
        const published = Date.parse(String(post.extra.publish_time_end || post.publish_at || ''));
        if (Number.isFinite(published) && (published < termSince.getTime() || published > now.getTime())) {
          const reason = `跳过 ${post.note_id} ${post.title.slice(0, 20)}：发布时间 ${beijingIso(published)} 超出范围 ${termSinceIso} ~ ${startIso}`;
          skipped.push(reason); console.log('[xhs]', reason);
          continue;
        }
        const payload = {
          note_id: post.note_id, keyword: term.word, title: post.title, content: post.content,
          author: post.author, url: post.url, publish_at: post.publish_at, likes: post.likes,
          comments: post.comments, collects: post.collects, shares: post.shares, source: post.source,
          extra: post.extra,
        };
        const guidance = {
          recommendation: 'uncertain', sentiment: 'neutral', score: 0,
          source: 'rules', reason: '本机采集，待人工/AI 复核', tags: [],
        };
        xhsRun(
          `insert into collection_candidates
             (run_id, scope, note_id, group_id, keyword, payload, guidance, verdict)
           values (?, ?, ?, ?, ?, ?, ?, 'pending')
           on conflict(scope, note_id) do nothing`,
          [runId, `group:${term.group_id}`, post.note_id, term.group_id, term.word, JSON.stringify(payload), JSON.stringify(guidance)],
        );
        candidates += 1;
        console.log('[xhs] 入库', post.note_id, post.title.slice(0, 24));
      }
      const entry = coverage.find((item) => item.term === term.word && item.project === term.group_name);
      if (entry) {
        entry.state = result.covered ? 'covered' : 'partial';
        entry.reason = result.reason || '';
      }
      if (result.covered) {
        const times = result.posts
          .map((post) => Date.parse(String(post.extra.publish_time_end || '')))
          .filter((value) => Number.isFinite(value))
          .sort((a, b) => b - a);
        if (times.length) {
          xhsRun(
            `insert into collection_cursors (scope, term, publish_at) values (?, ?, ?)
             on conflict(scope, term) do update set publish_at = max(collection_cursors.publish_at, excluded.publish_at)`,
            [scope, term.word, beijingIso(times[0])],
          );
        }
      }
    } catch (error: any) {
      errors.push(`${term.word}: ${error?.message || String(error)}`);
      const entry = coverage.find((item) => item.term === term.word && item.project === term.group_name);
      if (entry) { entry.state = 'failed'; entry.reason = error?.message || String(error); }
    }
  }

  const finalState = errors.length ? 'partial' : 'finished';
  const finished = beijingIso();
  Object.assign(snapshot, {
    state: finalState, phase: 'review', finished_at: finished,
    coverage, candidates, new_candidates: candidates, errors, warnings: skipped,
  });
  xhsRun('update collection_runs set snapshot = ? where id = ?', [JSON.stringify(snapshot), runId]);
  return { id: runId };
}

export function localSaveKeywords(items: { word: string; enabled: boolean; trusted?: boolean }[]): void {
  let group = xhsGet<Row>("select id from monitor_groups where name = '默认监控'", [], 'config');
  if (!group) {
    xhsRun(
      `insert into monitor_groups (name, description, enabled, mode, priority, created_at, updated_at)
       values ('默认监控', '', 1, 'exact', 'P1', datetime('now'), datetime('now'))`,
      [], 'config',
    );
    group = xhsGet<Row>("select id from monitor_groups where name = '默认监控'", [], 'config');
  }
  const groupId = Number(group?.id);
  xhsRun('update monitor_groups set enabled = 0 where id != ?', [groupId], 'config');
  xhsRun('update monitor_groups set enabled = 1 where id = ?', [groupId], 'config');
  xhsRun('delete from group_keywords where group_id = ?', [groupId], 'config');
  for (const item of items) {
    const word = String(item.word || '').trim();
    if (!word) continue;
    xhsRun("insert into group_keywords (group_id, word, kind, enabled, trusted) values (?, ?, 'core', ?, ?)",
      [groupId, word, item.enabled ? 1 : 0, item.trusted === false ? 0 : 1], 'config');
  }
}

export interface LlmConfig { apiKey?: string; baseUrl?: string; model?: string }

let aiJob: Record<string, unknown> = { state: 'idle', total: 0, done: 0 };

async function chatJson(cfg: LlmConfig, system: string, user: string): Promise<any | null> {
  const base = String(cfg.baseUrl || 'https://api.deepseek.com').replace(/\/$/, '');
  const url = base.endsWith('/v1') ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
  try {
    const response = await axios.post(url, {
      model: cfg.model || 'deepseek-chat',
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      temperature: 0.1,
      response_format: { type: 'json_object' },
    }, {
      headers: { Authorization: `Bearer ${cfg.apiKey || ''}` },
      timeout: 60000,
      proxy: false,
    });
    return JSON.parse(response.data.choices?.[0]?.message?.content || '{}');
  } catch (error: any) {
    console.error('[xhs] 模型调用失败', error?.message || String(error), error?.response?.status || '');
    return null;
  }
}

export async function localSyncComments(postId: unknown, _cfg: LlmConfig): Promise<{ accepted: boolean; comments: number }> {
  const post = xhsGet<Row>('select * from posts where id = ?', [postId]);
  if (!post) throw new Error('笔记不存在');
  const url = String(post.url || '');
  if (!url) throw new Error('笔记缺少原帖链接');
  const parsed = await fetchNoteDetail(url);
  const extra = json(post.extra);
  extra.comments_preview = parsed.comments.slice(0, 20);
  extra.comment_count_synced = parsed.comments.length;
  extra.comments_synced_at = beijingIso();
  xhsRun('update posts set comments = ?, extra = ? where id = ?', [
    Math.max(Number(post.comments || 0), parsed.comment_count), JSON.stringify(extra), postId,
  ]);
  return { accepted: true, comments: parsed.comments.length };
}

export function localAiStart(ids: number[], cfg: LlmConfig): Record<string, unknown> {
  resetStop();
  const jobId = randomUUID().replace(/-/g, '');
  console.log('[xhs] AI 复核启动', JSON.stringify(ids), cfg.model || '默认模型');
  aiJob = { id: jobId, state: 'running', total: ids.length, done: 0, items: [], candidate_ids: ids, phase: '开始' };
  setImmediate(() => { void runAi(jobId, ids, cfg); });
  return { id: jobId, candidate_ids: ids };
}

async function runAi(jobId: string, ids: number[], cfg: LlmConfig): Promise<void> {
  const items: Record<string, unknown>[] = [];
  for (const id of ids) {
    if (stopRequested()) { console.log('[xhs] AI 复核被停止标志中断'); break; }
    aiJob = { ...aiJob, phase: `复核 #${id}`, current: { id } };
    try {
      const row = xhsGet<Row>('select * from collection_candidates where id = ?', [id]);
      if (!row) continue;
      const data = json(row.payload);
      const guidance = json(row.guidance);
      const parsed = await fetchNoteDetail(String(data.url || ''));
      console.log('[xhs] AI 复核详情', id, '标题长度', parsed.title.length, '正文长度', parsed.content.length, '评论', parsed.comments.length);
      const terms = xhsAll<Row>(
        `select w.word from group_keywords w join monitor_groups g on g.id = w.group_id
         where g.id = ? and w.enabled = 1`,
        [row.group_id], 'config',
      ).map((item) => item.word).join('、');
      const system = '你是小红书舆情复核助手。只输出 JSON：{"recommendation":"keep|noise|uncertain","sentiment":"positive|neutral|negative","reason":"简短理由","tags":[]}';
      const user = `项目关键词：${terms}\n标题：${data.title || parsed.title}\n正文：${data.content || parsed.content}\n评论：${parsed.comments.slice(0, 10).map((item) => item.content).join(' / ')}`;
      const result = await chatJson(cfg, system, user);
      console.log('[xhs] AI 复核模型结果', id, result ? JSON.stringify(result).slice(0, 120) : 'null');
      const review = {
        state: result ? 'finished' : 'failed',
        original: Boolean(parsed.title || parsed.content),
        images: parsed.images.length,
        comments: parsed.comments.length,
        comments_synced: parsed.comments.length > 0,
        comment_limit: 20,
        comment_total: parsed.comment_count,
        previous_sentiment: guidance.sentiment || 'neutral',
        reason: result?.reason || '',
        at: beijingIso(),
        warnings: result ? [] : ['模型未返回可用结果'],
      };
      const extra = json(data.extra);
      if (parsed.title) data.title = parsed.title;
      if (parsed.content) data.content = parsed.content;
      extra.comments_preview = parsed.comments.slice(0, 20);
      extra.image_urls = parsed.images;
      data.extra = extra;
      const nextGuidance = result
        ? { ...guidance, recommendation: result.recommendation, sentiment: result.sentiment, reason: result.reason, tags: result.tags || [], ai_review: review }
        : { ...guidance, ai_review: review };
      xhsRun('update collection_candidates set payload = ?, guidance = ? where id = ?', [
        JSON.stringify(data), JSON.stringify(nextGuidance), id,
      ]);
      items.push({ id, title: String(data.title || ''), state: review.state, reason: review.reason });
    } catch (error: any) {
      console.error('[xhs] AI 复核异常', id, error?.message || String(error));
      items.push({ id, title: '', state: 'failed', reason: error?.message || String(error) });
    }
    aiJob = { ...aiJob, done: items.length, items };
  }
  console.log('[xhs] AI 复核结束', jobId, aiJob.state, items.length);
  aiJob = { ...aiJob, state: 'finished', current: null, phase: '' };
}

export function localAiStatus(): Record<string, unknown> {
  const pending = xhsAll<Row>("select count(*) n from collection_candidates where verdict = 'pending'")[0]?.n || 0;
  return { ...aiJob, pending: Number(pending) };
}

export function localAiResults(jobId: string): Record<string, unknown> {
  const ids: number[] = Array.isArray(aiJob.candidate_ids) ? aiJob.candidate_ids as number[] : [];
  if (aiJob.id !== jobId) throw new Error('AI 复核任务已失效');
  if (aiJob.state === 'running') throw new Error('AI 复核仍在进行');
  const items = ids.map((id) => {
    const row = xhsGet<Row>('select * from collection_candidates where id = ?', [id]);
    if (!row) return null;
    const data = json(row.payload);
    const guidance = json(row.guidance);
    return {
      id, run_id: row.run_id, review_kind: 'candidate', keyword: row.keyword,
      title: data.title || '', url: data.url, sentiment: guidance.sentiment,
      ai_review: guidance.ai_review,
    };
  }).filter(Boolean);
  return { items, total: items.length };
}

export function localDecide(payload: Record<string, unknown>): { verdict: string } {
  const id = Number(payload.id);
  const verdict = String(payload.verdict || '');
  const kind = String(payload.kind || 'candidate');
  const row = xhsGet<Row>('select * from collection_candidates where id = ?', [id]);
  if (!row) throw new Error('候选笔记不存在');
  if (row.verdict === verdict) return { verdict };

  xhsRun('update collection_candidates set verdict = ? where id = ? and verdict = ?', [verdict, id, 'pending']);
  if (kind !== 'candidate' || verdict !== 'kept') return { verdict };

  const data = json(row.payload);
  const guidance = json(row.guidance);
  const label = String(payload.sentiment || guidance.sentiment || 'neutral');
  const score = label === 'positive' ? 0.6 : label === 'negative' ? -0.6 : 0;
  const extra = {
    ...(data.extra || {}),
    tags: guidance.tags || [],
    sentiment_reason: guidance.reason || '',
    sentiment_source: payload.sentiment ? 'manual' : (guidance.source || ''),
    ai_review: guidance.ai_review,
    comments_preview: guidance.ai_review?.comments_preview || (data.extra || {}).comments_preview || [],
    image_urls: (data.extra || {}).image_urls || [],
  };
  let post = xhsGet<Row>('select id from posts where note_id = ?', [data.note_id]);
  if (!post) {
    xhsRun(
      `insert into posts
         (note_id, keyword, title, content, author, url, publish_at, collected_at, likes, comments,
          collects, shares, source, sentiment_label, sentiment_score, extra)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.note_id, data.keyword || row.keyword, data.title || '', data.content || '', data.author || '',
        data.url || '', data.publish_at || beijingIso(), beijingIso(),
        Number(data.likes || 0), Number(data.comments || 0), Number(data.collects || 0), Number(data.shares || 0),
        data.source || 'xhs_cdp', label, score, JSON.stringify(extra),
      ],
    );
    post = xhsGet<Row>('select id from posts where note_id = ?', [data.note_id]);
  }
  const postId = post?.id;
  if (postId && row.group_id) {
    xhsRun(
      'insert into post_groups (post_id, group_id) values (?, ?) on conflict(post_id, group_id) do nothing',
      [postId, row.group_id],
    );
  }
  if (postId) xhsRun('update collection_candidates set post_id = ? where id = ?', [postId, id]);
  return { verdict };
}

export function localStop(): boolean {
  requestStop();
  return true;
}

export const LOCAL_READ_OPS = new Set([
  'dashboard', 'notes', 'review', 'history', 'run', 'keywords', 'accounts', 'detail',
]);

export function localWorkbench(operation: string, payload: Record<string, unknown>): unknown {
  switch (operation) {
    case 'dashboard': return dashboard(payload);
    case 'notes': return notes(payload);
    case 'review': return review(payload);
    case 'history': return history(payload);
    case 'run': return run(payload);
    case 'keywords': return keywords();
    case 'accounts': return accounts();
    case 'detail': return detail(payload);
    default: throw new Error(`本地暂不支持：${operation}`);
  }
}
