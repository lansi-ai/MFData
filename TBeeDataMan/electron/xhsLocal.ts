import { randomUUID } from 'crypto';
import axios from 'axios';
import { xhsAll, xhsBatch, xhsGet, xhsRun } from './xhsStore';
import { collectWindow, fetchNoteContent, fetchNoteDetail, requestStop, resetStop, stopRequested } from './xhsCollector';
import { beijingIso } from './xhsDates';

type Row = Record<string, unknown>;

interface CollectTerm {
  group_id: number;
  group_name: string;
  word: string;
  trusted: boolean;
  since?: string;
  until?: string;
}

interface CollectOptions {
  mode: 'incremental' | 'backfill' | 'retry';
  terms?: CollectTerm[];
  sinceOverride?: string;
  untilOverride?: string;
  updateCursor: boolean;
  retryOf?: string;
  limit: number;
  sort: string;
}

const collectState: { running: boolean; runId: string; snapshot: Record<string, unknown> | null } = {
  running: false, runId: '', snapshot: null,
};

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

function toStamp(value: unknown): number {
  if (!value) return NaN;
  const text = String(value).trim().replace(' ', 'T');
  const normalized = /[+-]\d\d:?\d\d$|Z$/i.test(text) ? text : `${text}+08:00`;
  return Date.parse(normalized);
}

function pendingCount(): number {
  return Number(xhsGet<Row>("select count(*) n from collection_candidates where verdict = 'pending'")?.n || 0);
}

function officialName(userId: string): string | undefined {
  if (!userId) return undefined;
  return xhsGet<Row>(
    `select a.name from official_accounts a join monitor_groups g on g.id = a.group_id
     where a.user_id = ? and a.enabled = 1 and g.enabled = 1`,
    [userId], 'config',
  )?.name as string | undefined;
}

function mapPost(row: Row): Row {
  const extra = json(row.extra);
  const groupIds = xhsAll<Row>('select group_id from post_groups where post_id = ?', [row.id]).map((item) => Number(item.group_id));
  const groups = groupIds.map((groupId) =>
    xhsGet<Row>('select name from monitor_groups where id = ?', [groupId], 'config')?.name,
  ).filter(Boolean) as string[];
  const followup = xhsGet<Row>('select status, events from note_followups where post_id = ?', [row.id]);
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
    followup: followup?.status || 'pending',
    followup_events: json(followup?.events, []),
    official: officialName(String(extra.user_id || '')),
    comments: row.comments || 0,
    comments_preview: extra.comments_preview || [],
    comments_synced_count: extra.comment_count_synced,
    comments_synced_at: extra.comments_synced_at,
    content_fetched: Boolean(extra.content_fetched_at),
    content_fetched_at: extra.content_fetched_at,
    ai_review: extra.ai_review,
    image_urls: extra.image_urls || [],
    extra: { image_urls: extra.image_urls || [], comments_preview: extra.comments_preview || [] },
  };
}

function counts(list: Row[]) {
  const negative = list.filter((row) => row.sentiment_label === 'negative');
  return {
    total: list.length,
    negative: negative.length,
    unhandled: negative.filter((row) => (row.followup || 'pending') !== 'resolved').length,
  };
}

function lastSuccess(): { finished_at: string } | undefined {
  const rows = xhsAll<Row>('select snapshot from collection_runs order by started_at desc');
  for (const row of rows) {
    const snapshot = json(row.snapshot, {});
    if ((snapshot.state === 'finished' || snapshot.state === 'partial') && snapshot.finished_at) {
      return { finished_at: String(snapshot.finished_at) };
    }
  }
  return undefined;
}

function dashboard(payload: Record<string, unknown>): unknown {
  const hours = Math.max(1, Number(payload.hours || 24));
  const now = Date.now();
  const groups = xhsAll<Row>('select id, name from monitor_groups where enabled = 1 order by id', [], 'config');
  const projects = groups.map((group) => {
    const rows = xhsAll<Row>(
      `select distinct p.id, p.publish_at, p.sentiment_label, coalesce(nf.status, 'pending') followup
       from posts p
       left join post_groups pg on pg.post_id = p.id
       left join note_followups nf on nf.post_id = p.id
       where pg.group_id = ? or p.keyword = ?`,
      [group.id, group.name],
    );
    const lifetime = counts(rows);
    const recent = counts(rows.filter((row) => {
      const stamp = toStamp(row.publish_at);
      return Number.isFinite(stamp) && stamp >= now - hours * 3600000 && stamp <= now;
    }));
    const buckets = 6;
    const width = hours * 3600000 / buckets;
    const trend = Array.from({ length: buckets }, (_, index) => {
      const start = now - hours * 3600000 + index * width;
      const end = start + width;
      const inBucket = rows.filter((row) => {
        const stamp = toStamp(row.publish_at);
        return stamp >= start && stamp < end;
      });
      return {
        start: beijingIso(start), end: beijingIso(end),
        count: inBucket.length,
        negative: inBucket.filter((row) => row.sentiment_label === 'negative').length,
      };
    });
    return { name: group.name, recent, lifetime, trend };
  });
  const latestRow = xhsGet<Row>('select snapshot from collection_runs order by started_at desc limit 1');
  const priorityRow = xhsAll<Row>(
    `select p.* from posts p left join note_followups nf on nf.post_id = p.id
     where p.sentiment_label = 'negative' and coalesce(nf.status, 'pending') != 'resolved'
     order by p.publish_at desc limit 1`,
  )[0];
  return {
    projects,
    latest: latestRow ? json(latestRow.snapshot, null) : undefined,
    running: collectState.running,
    pending: pendingCount(),
    last_success: lastSuccess(),
    priority: priorityRow ? mapPost(priorityRow) : undefined,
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
  if (payload.q) {
    const text = `%${String(payload.q).trim()}%`;
    conditions.push('(title like ? or content like ? or author like ?)');
    params.push(text, text, text);
  }
  const where = conditions.length ? `where ${conditions.join(' and ')}` : '';
  let rows = xhsAll<Row>(`select * from posts ${where} order by publish_at desc, id desc`, params);
  const now = Date.now();
  const hours = Number(payload.hours || 0);
  if (hours > 0) rows = rows.filter((row) => {
    const stamp = toStamp(row.publish_at);
    return Number.isFinite(stamp) && stamp >= now - hours * 3600000 && stamp <= now;
  });
  if (payload.since) rows = rows.filter((row) => toStamp(row.publish_at) >= toStamp(payload.since));
  if (payload.until) rows = rows.filter((row) => toStamp(row.publish_at) < toStamp(payload.until));
  if (payload.followup) {
    rows = rows.filter((row) => (xhsGet<Row>('select status from note_followups where post_id = ?', [row.id])?.status || 'pending') === payload.followup);
  }
  if (payload.official === true || payload.official === 'true') {
    const ids = new Set(xhsAll<Row>(
      `select a.user_id from official_accounts a join monitor_groups g on g.id = a.group_id
       where a.enabled = 1 and g.enabled = 1`,
      [], 'config',
    ).map((row) => String(row.user_id)));
    rows = rows.filter((row) => ids.has(String(json(row.extra).user_id || '')));
  }
  return { total: rows.length, items: rows.slice(offset, offset + limit).map(mapPost) };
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
  if (payload.run_id) { conditions.push('c.run_id = ?'); params.push(payload.run_id); }
  const where = conditions.join(' and ');
  let rows = xhsAll<Row>(
    `select c.*, r.started_at run_started from collection_candidates c
     left join collection_runs r on r.id = c.run_id
     where ${where} order by r.started_at, c.id`,
    params,
  );
  if (payload.content_status === 'fetched' || payload.content_status === 'unfetched') {
    const fetched = payload.content_status === 'fetched';
    rows = rows.filter((row) => {
      const data = json(row.payload);
      const guidance = json(row.guidance);
      return Boolean(data.extra?.content_fetched_at || guidance.ai_review?.original) === fetched;
    });
  }
  const items = rows.slice(offset, offset + limit).map((row) => {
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
      content_fetched: Boolean(data.extra?.content_fetched_at || guidance.ai_review?.original),
      projects: row.group_id ? [xhsGet<Row>('select name from monitor_groups where id = ?', [row.group_id], 'config')?.name].filter(Boolean) : [],
      publish_date: data.extra?.publish_date,
      publish_time_end: data.extra?.publish_time_end,
      publish_time_known: data.extra?.publish_time_known,
      collected_at: iso(row.run_started),
    };
  });
  return { total: rows.length, items };
}

function history(payload: Record<string, unknown>): unknown {
  const limit = Math.min(Number(payload.limit || 50), 100);
  const offset = Math.max(Number(payload.offset || 0), 0);
  const total = Number(xhsGet<Row>('select count(*) n from collection_runs')?.n || 0);
  const rows = xhsAll<Row>(
    'select id, snapshot from collection_runs order by started_at desc limit ? offset ?', [limit, offset],
  );
  const items = rows.map((row) => {
    const snapshot = json(row.snapshot, {});
    const ingested = Number(xhsGet<Row>(
      "select count(*) n from collection_candidates where run_id = ? and verdict = 'kept'", [row.id],
    )?.n || 0);
    const excluded = Number(xhsGet<Row>(
      "select count(*) n from collection_candidates where run_id = ? and verdict = 'noise'", [row.id],
    )?.n || 0) + (snapshot.warnings || []).filter((item: any) => typeof item === 'string').length;
    return { id: row.id, ...snapshot, ingested, excluded };
  });
  return { total, items };
}

function run(payload: Record<string, unknown>): unknown {
  const id = String(payload.runId || '');
  const row = xhsGet<Row>('select snapshot from collection_runs where id = ?', [id]);
  if (!row) throw new Error('采集记录不存在');
  const snapshot = json(row.snapshot, {});
  const live = collectState.running && collectState.runId === id && collectState.snapshot
    ? { ...snapshot, ...collectState.snapshot } : snapshot;
  const warnings = (live.warnings || []) as Row[];
  const candidateIndex = new Map<string, Row>();
  for (const candidate of xhsAll<Row>(
    'select note_id, keyword, group_id from collection_candidates where run_id = ?', [id],
  )) {
    candidateIndex.set(String(candidate.note_id || ''), candidate);
  }
  for (const entry of warnings) {
    if (entry.term) continue;
    const candidate = candidateIndex.get(String(entry.note_id || ''));
    if (!candidate) continue;
    entry.term = String(candidate.keyword || '');
    entry.project = String(xhsGet<Row>('select name from monitor_groups where id = ?', [candidate.group_id], 'config')?.name || '');
  }
  const known = new Set(warnings.filter((item) => item.kind === 'ingested').map((item) => String(item.note_id || '')));
  for (const candidate of xhsAll<Row>(
    "select note_id, keyword, group_id, payload, guidance from collection_candidates where run_id = ? and verdict = 'kept'", [id],
  )) {
    const noteId = String(candidate.note_id || '');
    if (!noteId || known.has(noteId)) continue;
    const data = json(candidate.payload);
    const guidance = json(candidate.guidance);
    const reason = guidance.ai_review?.state === 'finished'
      ? 'AI 复核建议保留，人工确认入库'
      : '人工确认保留入库';
    warnings.push({
      kind: 'ingested', note_id: noteId, title: String(data.title || ''), reason,
      url: String(data.url || ''), at: guidance.ai_review?.at || '',
      term: String(candidate.keyword || ''),
      project: String(xhsGet<Row>('select name from monitor_groups where id = ?', [candidate.group_id], 'config')?.name || ''),
    });
  }
  live.warnings = warnings;
  const coverage = (live.coverage || []) as Row[];
  for (const item of coverage) {
    const group = xhsGet<Row>('select id from monitor_groups where name = ?', [item.project], 'config');
    const rows = xhsAll<Row>(
      `select verdict, guidance from collection_candidates
       where run_id = ? and keyword = ? and group_id = ?`,
      [id, item.term, group?.id ?? -1],
    );
    let ingested = 0; let pending = 0; let ignored = 0;
    let ignoredTime = 0; let ignoredRelevance = 0; let ignoredManual = 0;
    for (const candidate of rows) {
      const guidance = json(candidate.guidance);
      if (candidate.verdict === 'kept') ingested += 1;
      else if (candidate.verdict === 'pending') pending += 1;
      else if (candidate.verdict === 'noise') {
        ignored += 1;
        const reason = String(guidance.reason || '');
        const source = String(guidance.source || '');
        if (reason.includes('发布时间') || reason.includes('不在')) ignoredTime += 1;
        else if (reason.includes('关键词') || reason.includes('排除词')) ignoredRelevance += 1;
        else if (source === 'manual') ignoredManual += 1;
      }
    }
    const duplicates = warnings.filter((entry) =>
      entry.kind === 'duplicate' && entry.term === item.term && entry.project === item.project).length;
    Object.assign(item, {
      ingested, pending, ignored, ignored_time: ignoredTime,
      ignored_relevance: ignoredRelevance, ignored_manual: ignoredManual, duplicates,
      total: ingested + pending + ignored + duplicates,
    });
  }
  live.coverage = coverage;
  return live;
}

function keywords(): unknown {
  const rows = xhsAll<Row>(
    `select g.id group_id, g.name project, w.word, w.enabled, w.trusted from group_keywords w
     join monitor_groups g on g.id = w.group_id
     where g.enabled = 1 and w.kind != 'exclude' order by g.id, w.id`,
    [], 'config',
  );
  return {
    items: rows.map((row) => {
      const word = String(row.word || '').trim();
      const cursor = xhsGet<Row>('select publish_at from collection_cursors where scope = ? and term = ?',
        [`group:${row.group_id}`, word]);
      return {
        word,
        enabled: Boolean(row.enabled),
        trusted: row.trusted === undefined || row.trusted === null ? true : Boolean(row.trusted),
        project: String(row.project || ''),
        last_collected: cursor ? iso(cursor.publish_at) : undefined,
      };
    }),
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

function persistSnapshot(): void {
  if (!collectState.snapshot || !collectState.runId) return;
  xhsRun('update collection_runs set snapshot = ? where id = ?',
    [JSON.stringify(collectState.snapshot), collectState.runId]);
}

function refreshSnapshot(): void {
  if (!collectState.snapshot) return;
  collectState.snapshot.pending = pendingCount();
  persistSnapshot();
}

function buildTerms(): CollectTerm[] {
  const rows = xhsAll<Row>(
    `select g.id group_id, g.name group_name, w.word, w.trusted from group_keywords w
     join monitor_groups g on g.id = w.group_id
     where g.enabled = 1 and w.enabled = 1 and w.kind != 'exclude' order by g.id, w.id`,
    [], 'config',
  );
  const terms: CollectTerm[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const key = `${row.group_id}:${row.word}`;
    if (seen.has(key)) continue;
    seen.add(key);
    terms.push({
      group_id: Number(row.group_id), group_name: String(row.group_name), word: String(row.word),
      trusted: row.trusted === undefined || row.trusted === null ? true : Boolean(row.trusted),
    });
  }
  return terms;
}

function startCollect(options: CollectOptions): { id: string } {
  if (collectState.running) throw new Error('已有采集正在进行，请等待结束或点击停止');
  const terms = options.terms?.length ? options.terms : buildTerms();
  const runId = randomUUID().replace(/-/g, '');
  const now = new Date();
  const startIso = beijingIso(now);
  const defaultSince = options.sinceOverride || beijingIso(now.getTime() - 86400000);
  const untilIso = options.untilOverride || startIso;
  const coverage = terms.map((term) => ({
    project: term.group_name, term: term.word,
    since: term.since || defaultSince, until: term.until || untilIso, state: 'pending',
  }));
  const snapshot: Record<string, unknown> = {
    id: runId, state: 'running', phase: 'collecting', started_at: startIso,
    range: options.mode === 'backfill' ? '补采' : options.mode === 'retry' ? '重试补采' : '手动增量',
    trigger: options.mode, since: defaultSince, until: untilIso, coverage,
    candidates: 0, direct: 0, new_candidates: 0, pending: pendingCount(),
    collected: 0, total: terms.length, errors: [], warnings: [],
    ...(options.retryOf ? { retry_of: options.retryOf } : {}),
  };
  xhsRun('insert into collection_runs (id, started_at, snapshot) values (?, ?, ?)',
    [runId, startIso, JSON.stringify(snapshot)]);
  collectState.running = true;
  collectState.runId = runId;
  collectState.snapshot = snapshot;
  setImmediate(() => {
    void runCollect(options, runId, terms, new Date())
      .catch((error: any) => {
        const errors = (snapshot.errors as string[] | undefined) || [];
        errors.push(error?.message || String(error));
        snapshot.errors = errors;
        snapshot.state = 'failed';
        snapshot.phase = 'review';
      })
      .finally(() => {
        collectState.running = false;
        snapshot.finished_at = beijingIso();
        snapshot.pending = pendingCount();
        persistSnapshot();
      });
  });
  return { id: runId };
}

async function runCollect(
  options: CollectOptions, runId: string, terms: CollectTerm[], now: Date,
): Promise<void> {
  const snapshot = collectState.snapshot;
  if (!snapshot) return;
  const rawLimit = Math.max(options.limit * 3, 60);
  const errors: string[] = snapshot.errors as string[] || [];
  const warnings: Row[] = snapshot.warnings as Row[] || [];
  const skip = (kind: string, noteId: string, title: string, reason: string, url = '', extra: Row = {}): void => {
    const entry: Row = { kind, note_id: noteId, title, reason, url, at: beijingIso(), ...extra };
    warnings.push(entry);
    console.log('[xhs]', `${title || noteId}：${reason}`);
  };
  let candidates = 0;
  let direct = 0;

  for (let index = 0; index < terms.length; index += 1) {
    const term = terms[index];
    if (stopRequested()) {
      for (const item of (snapshot.coverage as Row[] || [])) {
        if (item.state === 'pending') { item.state = 'interrupted'; item.reason = '用户已停止采集'; }
      }
      break;
    }
    const scope = `group:${term.group_id}`;
    const cursor = xhsGet<Row>('select publish_at from collection_cursors where scope = ? and term = ?', [scope, term.word]);
    const termSince = term.since
      ? new Date(toStamp(term.since))
      : cursor?.publish_at
        ? new Date(toStamp(cursor.publish_at) - 60 * 60000)
        : new Date(now.getTime() - 86400000);
    const termUntil = term.until ? new Date(toStamp(term.until)) : now;
    const termSinceIso = beijingIso(termSince);
    const entry = (snapshot.coverage as Row[] || []).find((item) =>
      item.term === term.word && item.project === term.group_name);
    if (entry) { entry.since = termSinceIso; entry.until = beijingIso(termUntil); }
    snapshot.phase = 'collecting';
    snapshot.target = `${term.group_name} · ${term.word}`;
    snapshot.collected = index;
    snapshot.total = terms.length;
    refreshSnapshot();

    try {
      const rules = xhsAll<Row>('select word, kind, enabled from group_keywords where group_id = ?',
        [term.group_id], 'config');
      const coreWords = rules.filter((row) => row.kind === 'core' && row.enabled).map((row) => String(row.word).trim()).filter(Boolean);
      const searchWords = rules.filter((row) => row.kind === 'query' && row.enabled).map((row) => String(row.word).trim()).filter(Boolean);
      const excludeWords = rules.filter((row) => row.kind === 'exclude' && row.enabled).map((row) => String(row.word).trim()).filter(Boolean);
      const relevant = (post: { title: string; content: string; author: string }): boolean => {
        const text = `${post.title} ${post.content} ${post.author}`;
        if (excludeWords.some((word) => text.includes(word))) return false;
        if (term.trusted) return true;
        return coreWords.some((word) => text.includes(word)) || searchWords.some((word) => text.includes(word));
      };

      const result = await collectWindow(term.word, termSince, rawLimit, 9222, options.sort);
      let termCount = 0;
      for (const post of result.posts) {
        if (termCount >= options.limit) break;
        const existing = xhsGet<Row>(
          'select id, verdict from collection_candidates where scope = ? and note_id = ?', [scope, post.note_id],
        );
        if (existing) {
          skip('duplicate', post.note_id, post.title, '已存在，去重跳过', post.url,
            { term: term.word, project: term.group_name, publish_at: post.publish_at });
          termCount += 1;
          continue;
        }
        const payload = {
          note_id: post.note_id, keyword: term.word, title: post.title, content: post.content,
          author: post.author, url: post.url, publish_at: post.publish_at, likes: post.likes,
          comments: post.comments, collects: post.collects, shares: post.shares, source: post.source,
          extra: post.extra,
        };
        const guidance = {
          recommendation: 'keep', sentiment: 'neutral', score: 0,
          source: 'rules', reason: '本机采集，按卡片标题分流', tags: [],
        };
        const exclude = (reason: string, kind: string, publishAt = ''): void => {
          skip(kind, post.note_id, post.title, reason, post.url,
            { term: term.word, project: term.group_name, publish_at: publishAt || post.publish_at });
          xhsBatch(() => {
            xhsRun(
              `insert into collection_candidates
                 (run_id, scope, note_id, group_id, keyword, payload, guidance, verdict)
               values (?, ?, ?, ?, ?, ?, ?, 'noise')`,
              [runId, scope, post.note_id, term.group_id, term.word, JSON.stringify(payload),
                JSON.stringify({ ...guidance, recommendation: 'noise', source: 'system', reason })],
            );
          });
        };
        if (!relevant(post)) {
          exclude('未命中项目关键词或命中排除词', 'relevance', post.publish_at);
          termCount += 1;
          continue;
        }
        const published = toStamp(post.extra.publish_time_end || post.publish_at);
        if (Number.isFinite(published) && (published < termSince.getTime() || published > termUntil.getTime())) {
          exclude(published < termSince.getTime() ? '早于采集范围' : '晚于采集范围', 'time', beijingIso(published));
          termCount += 1;
          continue;
        }
        xhsBatch(() => {
          if (term.trusted || relevant(post)) {
            const postId = ensurePost(payload, term.group_id, 'neutral', 0, payload.extra);
            if (postId) {
              xhsRun(
                `insert into collection_candidates
                   (run_id, scope, note_id, group_id, keyword, payload, guidance, verdict, post_id)
                 values (?, ?, ?, ?, ?, ?, ?, 'kept', ?)`,
                [runId, scope, post.note_id, term.group_id, term.word,
                  JSON.stringify(payload), JSON.stringify(guidance), postId],
              );
              direct += 1;
              skip('ingested', post.note_id, post.title,
                term.trusted
                  ? `关键词「${term.word}」为可信任，搜索结果直接入库`
                  : `卡片标题命中关键词「${term.word}」，直接入库`, post.url,
                { term: term.word, project: term.group_name, publish_at: post.publish_at });
            }
          } else {
            xhsRun(
              `insert into collection_candidates
                 (run_id, scope, note_id, group_id, keyword, payload, guidance, verdict)
               values (?, ?, ?, ?, ?, ?, ?, 'pending')`,
              [runId, scope, post.note_id, term.group_id, term.word, JSON.stringify(payload), JSON.stringify(guidance)],
            );
            candidates += 1;
          }
        });
        termCount += 1;
        console.log('[xhs] 采集入库', post.note_id, post.title.slice(0, 24));
      }
      if (entry) {
        entry.state = result.covered ? 'covered' : 'partial';
        entry.reason = result.reason || '';
        entry.checkpoint = termSinceIso;
      }
      if (result.covered && options.updateCursor) {
        const times = result.posts
          .map((post) => toStamp(post.extra.publish_time_end))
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
      if (entry) { entry.state = 'failed'; entry.reason = error?.message || String(error); }
    }
    snapshot.collected = index + 1;
    snapshot.candidates = candidates;
    snapshot.direct = direct;
    snapshot.new_candidates = candidates;
    refreshSnapshot();
  }
  snapshot.state = errors.length ? 'partial' : 'finished';
  snapshot.phase = 'review';
  snapshot.target = '';
  snapshot.candidates = candidates;
  snapshot.direct = direct;
  snapshot.new_candidates = candidates;
  snapshot.errors = errors;
  snapshot.warnings = warnings;
  snapshot.pending = pendingCount();
}

export async function localCollect(payload: Record<string, unknown>): Promise<{ id: string }> {
  resetStop();
  const mode = payload.mode === 'backfill' ? 'backfill' : 'incremental';
  const from = String(payload.start_date || '').trim();
  const to = String(payload.end_date || '').trim();
  const sinceOverride = mode === 'backfill' && from ? `${from}T00:00:00` : undefined;
  const untilOverride = mode === 'backfill' && to ? `${to}T23:59:59` : undefined;
  return startCollect({
    mode,
    sinceOverride,
    untilOverride,
    updateCursor: mode !== 'backfill',
    limit: Math.min(Math.max(Number(payload.limit || 30), 1), 100),
    sort: String(payload.sort || 'time_descending'),
  });
}

function ensurePost(data: Row, groupId: number, label: string, score: number, extra: Row): number | null {
  const noteId = String(data.note_id || '');
  if (!noteId) return null;
  let post = xhsGet<Row>('select id from posts where note_id = ?', [noteId]);
  if (!post) {
    xhsRun(
      `insert into posts
         (note_id, keyword, title, content, author, url, publish_at, collected_at, likes, comments,
          collects, shares, source, sentiment_label, sentiment_score, extra)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [noteId, String(data.keyword || ''), String(data.title || ''), String(data.content || ''),
        String(data.author || ''), String(data.url || ''), String(data.publish_at || beijingIso()), beijingIso(),
        Number(data.likes || 0), Number(data.comments || 0), Number(data.collects || 0), Number(data.shares || 0),
        String(data.source || 'xhs_cdp'), label, score, JSON.stringify(extra)],
    );
    post = xhsGet<Row>('select id from posts where note_id = ?', [noteId]);
  }
  const postId = post?.id;
  if (postId && groupId) {
    xhsRun('insert into post_groups (post_id, group_id) values (?, ?) on conflict(post_id, group_id) do nothing',
      [postId, groupId]);
  }
  return postId ? Number(postId) : null;
}

export function localSaveKeywords(items: { word: string; enabled: boolean; trusted?: boolean; project?: string }[]): void {
  const byProject = new Map<string, typeof items>();
  for (const item of items) {
    const project = String(item.project || '').trim() || '默认监控';
    const list = byProject.get(project) || [];
    list.push(item);
    byProject.set(project, list);
  }
  xhsBatch(() => {
    const keepGroups: number[] = [];
    for (const [name, list] of byProject) {
      let group = xhsGet<Row>('select id from monitor_groups where name = ?', [name], 'config');
      if (!group) {
        xhsRun(
          `insert into monitor_groups (name, description, enabled, mode, priority, created_at, updated_at)
           values (?, '', 1, 'exact', 'P1', datetime('now'), datetime('now'))`,
          [name], 'config',
        );
        group = xhsGet<Row>('select id from monitor_groups where name = ?', [name], 'config');
      }
      const groupId = Number(group?.id);
      keepGroups.push(groupId);
      xhsRun('update monitor_groups set enabled = 1, updated_at = datetime(\'now\') where id = ?', [groupId], 'config');
      xhsRun("delete from group_keywords where group_id = ? and kind != 'exclude'", [groupId], 'config');
      for (const item of list) {
        const word = String(item.word || '').trim();
        if (!word) continue;
        xhsRun(
          "insert into group_keywords (group_id, word, kind, enabled, trusted) values (?, ?, ?, ?, ?)",
          [groupId, word, word === name ? 'core' : 'query', item.enabled ? 1 : 0, item.trusted === false ? 0 : 1],
          'config',
        );
      }
    }
    for (const group of xhsAll<Row>('select id from monitor_groups', [], 'config')) {
      if (!keepGroups.includes(Number(group.id))) {
        xhsRun('update monitor_groups set enabled = 0 where id = ?', [group.id], 'config');
      }
    }
  });
}

export async function localFetchContent(id: unknown, kind = 'candidate'): Promise<Row> {
  const table = kind === 'post' ? 'posts' : 'collection_candidates';
  const row = xhsGet<Row>(`select * from ${table} where id = ?`, [id]);
  if (!row) throw new Error('笔记不存在');
  const data = kind === 'post' ? { extra: json(row.extra) } : json(row.payload);
  const url = String(data.url || '');
  if (!url) throw new Error('笔记缺少原帖链接');
  const detail = await fetchNoteDetail(url);
  const extra = { ...(json(data.extra) || {}) };
  extra.content_fetched_at = beijingIso();
  extra.comments_preview = detail.comments.slice(0, 20);
  extra.comment_count_synced = detail.comments.length;
  extra.comments_synced_at = extra.content_fetched_at;
  extra.image_urls = detail.images;
  if (detail.title) data.title = detail.title;
  if (detail.content) data.content = detail.content;
  data.extra = extra;
  xhsBatch(() => {
    if (kind === 'post') {
      xhsRun('update posts set title = ?, content = ?, comments = ?, extra = ? where id = ?', [
        String(data.title || row.title || ''), String(data.content || row.content || ''),
        Math.max(Number(row.comments || 0), detail.comment_count), JSON.stringify(extra), id,
      ]);
    } else {
      const guidance = json(row.guidance);
      xhsRun('update collection_candidates set payload = ?, guidance = ? where id = ?', [
        JSON.stringify(data), JSON.stringify(guidance), id,
      ]);
    }
  });
  return { id: Number(id), title: String(data.title || ''), content: String(data.content || ''),
    images: detail.images, comments: detail.comments.length, content_fetched: true };
}

export async function localBatchFetchContent(ids: number[], kind = 'candidate'): Promise<{ items: Row[] }> {
  const items: Row[] = [];
  for (const id of ids) {
    try { items.push(await localFetchContent(id, kind)); }
    catch (error: any) { items.push({ id, error: error?.message || String(error) }); }
  }
  return { items };
}

export interface LlmConfig { apiKey?: string; baseUrl?: string; model?: string }

let aiJob: Record<string, unknown> = { state: 'idle', total: 0, done: 0 };

async function chatJson(cfg: LlmConfig, system: string, user: string): Promise<any | null> {
  const base = String(cfg.baseUrl || 'https://api.deepseek.com').replace(/\/$/, '');
  const url = base.endsWith('/v1') ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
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
    }
  }
  return null;
}

export async function localSyncComments(postId: unknown, _cfg: LlmConfig): Promise<{ accepted: boolean; comments: number }> {
  const post = xhsGet<Row>('select * from posts where id = ?', [postId]);
  if (!post) throw new Error('笔记不存在');
  const url = String(post.url || '');
  if (!url) throw new Error('笔记缺少原帖链接');
  const parsed = await fetchNoteDetail(url);
  const extra = json(post.extra);
  extra.comments_preview = parsed.comments.map((comment) => ({
    ...comment, official: officialName(comment.user_id) || undefined,
  }));
  extra.comment_count_synced = parsed.comments.length;
  extra.comments_synced_at = beijingIso();
  extra.content_fetched_at = beijingIso();
  xhsRun('update posts set comments = ?, extra = ? where id = ?', [
    Math.max(Number(post.comments || 0), parsed.comment_count), JSON.stringify(extra), postId,
  ]);
  return { accepted: true, comments: parsed.comments.length };
}

export function localAiStart(ids: number[], cfg: LlmConfig): Record<string, unknown> {
  resetStop();
  const jobId = randomUUID().replace(/-/g, '');
  aiJob = { id: jobId, state: 'running', total: ids.length, done: 0, items: [], candidate_ids: ids, phase: '开始' };
  setImmediate(() => { void runAi(jobId, ids, cfg); });
  return { id: jobId, candidate_ids: ids };
}

async function reviewOne(id: number, cfg: LlmConfig): Promise<Record<string, unknown>> {
  const row = xhsGet<Row>('select * from collection_candidates where id = ?', [id]);
  if (!row) return { id, title: '', state: 'failed', reason: '候选不存在' };
  const data = json(row.payload);
  const guidance = json(row.guidance);
  const parsed = await fetchNoteDetail(String(data.url || ''));
  const terms = xhsAll<Row>(
    `select w.word from group_keywords w join monitor_groups g on g.id = w.group_id
     where g.id = ? and w.enabled = 1`,
    [row.group_id], 'config',
  ).map((item) => item.word).join('、');
  const system = '你是小红书舆情复核助手。只输出 JSON：{"recommendation":"keep|noise|uncertain","sentiment":"positive|neutral|negative","reason":"简短理由","tags":[]}';
  const user = `项目关键词：${terms}\n标题：${data.title || parsed.title}\n正文：${data.content || parsed.content}\n评论：${parsed.comments.slice(0, 10).map((item) => item.content).join(' / ')}`;
  const result = await chatJson(cfg, system, user);
  const review = {
    state: result ? 'finished' : 'failed',
    recommendation: result?.recommendation || guidance.recommendation || 'uncertain',
    sentiment: result?.sentiment || guidance.sentiment || 'neutral',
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
  const extra = { ...(json(data.extra) || {}) };
  if (parsed.title) data.title = parsed.title;
  if (parsed.content) data.content = parsed.content;
  extra.comments_preview = parsed.comments.slice(0, 20);
  extra.image_urls = parsed.images;
  extra.content_fetched_at = beijingIso();
  data.extra = extra;
  const nextGuidance = result
    ? { ...guidance, recommendation: review.recommendation, sentiment: review.sentiment,
        reason: review.reason, tags: result.tags || [], ai_review: review }
    : { ...guidance, ai_review: review };
  xhsBatch(() => {
    xhsRun('update collection_candidates set payload = ?, guidance = ? where id = ?',
      [JSON.stringify(data), JSON.stringify(nextGuidance), id]);
  });
  return { id, title: String(data.title || ''), state: review.state, reason: review.reason };
}

async function runAi(jobId: string, ids: number[], cfg: LlmConfig): Promise<void> {
  const items: Record<string, unknown>[] = [];
  const concurrency = Math.min(3, Math.max(1, ids.length));
  for (let start = 0; start < ids.length; start += concurrency) {
    if (stopRequested()) { aiJob = { ...aiJob, state: 'finished', error: '用户已停止 AI 复核' }; return; }
    const chunk = ids.slice(start, start + concurrency);
    const first = xhsGet<Row>('select title from collection_candidates where id = ?', [chunk[0]]);
    aiJob = { ...aiJob, phase: 'AI 复核中', current: { id: chunk[0], title: String(first?.title || '') } };
    const settled = await Promise.all(chunk.map(async (id) => {
      try { return await reviewOne(id, cfg); }
      catch (error: any) {
        console.error('[xhs] AI 复核异常', id, error?.message || String(error));
        return { id, title: '', state: 'failed', reason: error?.message || String(error) };
      }
    }));
    items.push(...settled);
    aiJob = { ...aiJob, done: items.length, items };
  }
  aiJob = { ...aiJob, state: 'finished', current: null, phase: '' };
}

export function localAiStatus(): Record<string, unknown> {
  const pending = pendingCount();
  const unconfirmed = Number(xhsAll<Row>(
    `select count(*) n from collection_candidates c
     where c.verdict = 'pending' and c.guidance like '%"ai_review"%'
       and c.guidance like '%"state":"finished"%'`,
  )[0]?.n || 0);
  return { ...aiJob, pending, unconfirmed };
}

export function localAiResults(jobId: string): Record<string, unknown> {
  if (jobId !== 'pending' && aiJob.id !== jobId) throw new Error('AI 复核任务已失效');
  if (jobId !== 'pending' && aiJob.state === 'running') throw new Error('AI 复核仍在进行');
  let rows: Row[];
  if (jobId === 'pending') {
    rows = xhsAll<Row>(
      `select * from collection_candidates where verdict = 'pending' and guidance like '%"ai_review"%'
       order by id desc limit 100`,
    );
  } else {
    const ids: number[] = Array.isArray(aiJob.candidate_ids) ? aiJob.candidate_ids as number[] : [];
    rows = ids.map((id) => xhsGet<Row>('select * from collection_candidates where id = ?', [id])).filter(Boolean) as Row[];
  }
  const items = rows.map((row) => {
    const data = json(row.payload);
    const guidance = json(row.guidance);
    return {
      id: row.id, run_id: row.run_id, review_kind: 'candidate', keyword: row.keyword,
      title: data.title || '', url: data.url, sentiment: guidance.sentiment,
      ai_review: guidance.ai_review,
    };
  });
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
    ...(json(data.extra) || {}),
    tags: guidance.tags || [],
    sentiment_reason: guidance.reason || '',
    sentiment_source: payload.sentiment ? 'manual' : (guidance.source || ''),
    ai_review: guidance.ai_review,
    comments_preview: (json(data.extra) || {}).comments_preview || [],
    image_urls: (json(data.extra) || {}).image_urls || [],
  };
  xhsBatch(() => {
    const postId = ensurePost(data, Number(row.group_id || 0), label, score, extra);
    if (postId) xhsRun('update collection_candidates set post_id = ? where id = ?', [postId, id]);
  });
  return { verdict };
}

export function localUpdatePost(payload: Record<string, unknown>): Row {
  const id = Number(payload.id);
  const label = String(payload.sentiment || '');
  if (!['positive', 'neutral', 'negative'].includes(label)) throw new Error('无效的 emotions 标签');
  const post = xhsGet<Row>('select * from posts where id = ?', [id]);
  if (!post) throw new Error('笔记不存在');
  const score = label === 'positive' ? 0.6 : label === 'negative' ? -0.6 : 0;
  const extra = json(post.extra);
  extra.sentiment_source = 'manual';
  extra.manual_sentiment = true;
  xhsBatch(() => {
    xhsRun('update posts set sentiment_label = ?, sentiment_score = ?, extra = ? where id = ?',
      [label, score, JSON.stringify(extra), id]);
  });
  return mapPost(xhsGet<Row>('select * from posts where id = ?', [id])!);
}

export function localDeletePost(payload: Record<string, unknown>): { deleted: boolean } {
  const id = Number(payload.id);
  const post = xhsGet<Row>('select id from posts where id = ?', [id]);
  if (!post) throw new Error('笔记不存在');
  const candidate = xhsGet<Row>('select * from collection_candidates where post_id = ?', [id]);
  xhsBatch(() => {
    xhsRun('delete from note_followups where post_id = ?', [id]);
    xhsRun('delete from post_groups where post_id = ?', [id]);
    xhsRun('delete from group_post_noise where post_id = ?', [id]);
    if (candidate) {
      const guidance = json(candidate.guidance);
      xhsRun('update collection_candidates set verdict = ?, post_id = null, guidance = ? where id = ?', [
        'noise', JSON.stringify({ ...guidance, recommendation: 'noise', source: 'manual', reason: '人工删除' }), candidate.id,
      ]);
      const snapshot = xhsGet<Row>('select snapshot from collection_runs where id = ?', [candidate.run_id]);
      if (snapshot) {
        const value = json(snapshot.snapshot, {});
        const warnings = value.warnings || [];
        warnings.push({
          kind: 'ignored', note_id: candidate.note_id, title: json(candidate.payload).title || '',
          reason: '人工删除，移入已忽略', url: json(candidate.payload).url || '', at: beijingIso(),
        });
        value.warnings = warnings;
        xhsRun('update collection_runs set snapshot = ? where id = ?', [JSON.stringify(value), candidate.run_id]);
      }
    } else {
      xhsRun('update collection_candidates set post_id = null where post_id = ?', [id]);
    }
    xhsRun('delete from posts where id = ?', [id]);
  });
  return { deleted: true };
}

export function localFollowup(payload: Record<string, unknown>): Row {
  const id = Number(payload.id);
  const status = String(payload.status || '');
  if (!['pending', 'replied', 'resolved'].includes(status)) throw new Error('无效的处理状态');
  const post = xhsGet<Row>('select * from posts where id = ?', [id]);
  if (!post) throw new Error('笔记不存在');
  if (post.sentiment_label !== 'negative') throw new Error('只有负面笔记支持处理流程');
  const current = xhsGet<Row>('select * from note_followups where post_id = ?', [id]);
  const old = String(current?.status || 'pending');
  if (old !== status && status !== ({ pending: 'replied', replied: 'resolved', resolved: 'pending' } as Record<string, string>)[old]) {
    throw new Error('处理状态已变化，请刷新后重试');
  }
  const events = json(current?.events, []) as Row[];
  const event: Row = { status, at: beijingIso() };
  if (status === 'replied') {
    const commentId = String(payload.comment_id || '');
    const comment = (json(json(post.extra).comments_preview, []) as Row[])
      .find((item) => String(item.id || '') === commentId);
    const name = comment ? officialName(String(comment.user_id || '')) : undefined;
    if (!comment || !name) throw new Error('请选择已同步的官方账号回复作为凭证');
    event.evidence = { ...comment, official: name };
  }
  xhsBatch(() => {
    xhsRun(
      `insert into note_followups (post_id, status, events) values (?, ?, ?)
       on conflict(post_id) do update set status = excluded.status, events = excluded.events`,
      [id, status, JSON.stringify([...events, event])],
    );
  });
  return mapPost(xhsGet<Row>('select * from posts where id = ?', [id])!);
}

function userIdFromUrl(url: string): string {
  const match = String(url || '').match(/user\/profile\/([0-9a-zA-Z]{16,32})/);
  return match ? match[1] : '';
}

export function localAddAccount(payload: Record<string, unknown>): Row {
  const userId = userIdFromUrl(String(payload.url || '')) || String(payload.id || '');
  if (!userId) throw new Error('无法从小红书主页链接提取用户 ID');
  const name = String(payload.name || '').trim();
  if (!name) throw new Error('请填写账号名称');
  const project = String(payload.project || '').trim();
  const group = xhsGet<Row>('select id from monitor_groups where name = ?', [project], 'config');
  if (!group) throw new Error('请选择有效的监控项目');
  xhsBatch(() => {
    xhsRun(
      `insert into official_accounts (user_id, name, group_id, enabled) values (?, ?, ?, ?)
       on conflict(user_id) do update set name = excluded.name, group_id = excluded.group_id, enabled = excluded.enabled`,
      [userId, name, group.id, payload.enabled === false ? 0 : 1], 'config',
    );
  });
  return { id: userId, name, project, enabled: payload.enabled !== false,
    profile: `https://www.xiaohongshu.com/user/profile/${userId}` };
}

export function localEditAccount(payload: Record<string, unknown>): Row {
  const userId = String(payload.id || userIdFromUrl(String(payload.url || '')) || '');
  if (!userId) throw new Error('缺少账号 ID');
  const name = String(payload.name || '').trim();
  const project = String(payload.project || '').trim();
  const group = xhsGet<Row>('select id from monitor_groups where name = ?', [project], 'config');
  if (!name || !group) throw new Error('请填写账号名称并选择监控项目');
  xhsBatch(() => {
    xhsRun('update official_accounts set name = ?, group_id = ?, enabled = ? where user_id = ?',
      [name, group.id, payload.enabled === false ? 0 : 1, userId], 'config');
  });
  return { id: userId, name, project, enabled: payload.enabled !== false,
    profile: `https://www.xiaohongshu.com/user/profile/${userId}` };
}

export async function localImportNote(payload: Record<string, unknown>): Promise<{ post: Row }> {
  const url = String(payload.url || '').trim();
  if (!url) throw new Error('请输入小红书原帖链接');
  const detail = await fetchNoteDetail(url);
  const userId = detail.author_id;
  if (!userId) throw new Error('无法读取原帖作者，请检查链接');
  const account = xhsGet<Row>(
    `select a.name, g.id group_id, g.name project from official_accounts a
     join monitor_groups g on g.id = a.group_id
     where a.user_id = ? and a.enabled = 1 and g.enabled = 1`,
    [userId], 'config',
  );
  if (!account) throw new Error('该作者不是已启用的官方账号，无法补录');
  const data = {
    note_id: detail.note_id || (String(url).match(/(?:explore|discovery\/item)\/([0-9a-zA-Z]{16,32})/) || [])[1] || '',
    keyword: account.project,
    title: detail.title,
    content: detail.content,
    author: detail.author,
    url: detail.url || url,
    publish_at: detail.publish_at || beijingIso(),
    likes: 0, comments: detail.comment_count, collects: 0, shares: 0, source: 'official_import',
  };
  const extra = {
    user_id: userId, image_urls: detail.images, comments_preview: detail.comments.slice(0, 20),
    content_fetched_at: beijingIso(), publish_time_known: Boolean(detail.publish_at),
  };
  let postId: number | null = null;
  xhsBatch(() => {
    postId = ensurePost(data, Number(account.group_id), 'neutral', 0, extra);
  });
  const post = xhsGet<Row>('select * from posts where id = ?', [postId || -1]);
  if (!post) throw new Error('补录失败');
  return { post: mapPost(post) };
}

export async function localRetry(payload: Record<string, unknown>): Promise<{ id: string }> {
  const runId = String(payload.runId || '');
  const row = xhsGet<Row>('select snapshot from collection_runs where id = ?', [runId]);
  if (!row) throw new Error('采集记录不存在');
  const snapshot = json(row.snapshot, {});
  const coverage = (snapshot.coverage || []) as Row[];
  const terms: CollectTerm[] = [];
  for (const item of coverage) {
    if (item.state === 'covered') continue;
    const group = xhsGet<Row>('select id from monitor_groups where name = ?', [item.project], 'config');
    if (!group) continue;
    terms.push({
      group_id: Number(group.id), group_name: String(item.project), word: String(item.term),
      trusted: true, since: item.since ? String(item.since) : undefined, until: item.until ? String(item.until) : undefined,
    });
  }
  if (!terms.length) throw new Error('没有需要重试的关键词');
  resetStop();
  return startCollect({
    mode: 'retry', terms, updateCursor: false, retryOf: runId,
    limit: Math.min(Math.max(Number(payload.limit || 30), 1), 100),
    sort: String(payload.sort || 'time_descending'),
  });
}

export async function localBrowserStatus(): Promise<{ connected: boolean }> {
  try {
    const response = await axios.get('http://127.0.0.1:9222/json/version', { timeout: 1500, proxy: false });
    return { connected: response.status === 200 };
  } catch {
    return { connected: false };
  }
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
