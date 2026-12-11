import axios from 'axios';
import { chromium } from 'playwright-core';
import { beijingIso, parseXhsDateLabel, toInt } from './xhsDates';

const UA_MOBILE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

export interface NoteDetail {
  note_id: string;
  title: string;
  content: string;
  author: string;
  author_id: string;
  url: string;
  publish_at: string;
  images: string[];
  comments: { id: string; author: string; user_id: string; parent_id: string; content: string; likes: number }[];
  comment_count: number;
}

export async function fetchNoteDetail(url: string): Promise<NoteDetail> {
  const response = await axios.get(url, {
    headers: { 'User-Agent': UA_MOBILE, 'Accept-Language': 'zh-CN,zh;q=0.9' },
    timeout: 15000,
    proxy: false,
  });
  const html = String(response.data || '');
  const match = html.match(/__INITIAL_STATE__\s*=\s*([\s\S]*?)<\/script>/);
  if (!match) return { note_id: '', title: '', content: '', author: '', author_id: '', url: '', publish_at: '', images: [], comments: [], comment_count: 0 };
  let state: any;
  try { state = JSON.parse(match[1].replace(/\bundefined\b/g, 'null')); } catch {
    return { note_id: '', title: '', content: '', author: '', author_id: '', url: '', publish_at: '', images: [], comments: [], comment_count: 0 };
  }
  const data = state?.noteData?.data || {};
  const note = data.noteData || {};
  const comments: NoteDetail['comments'] = [];
  for (const row of (data.commentData?.comments || [])) {
    if (row?.content) comments.push({
      id: String(row.id || ''), author: String(row.user?.nickname || ''),
      user_id: String(row.user?.userId || ''), parent_id: '', content: String(row.content),
      likes: Number(row.likeCount || 0),
    });
    for (const sub of (row.subComments || []).slice(0, 3)) {
      if (sub?.content) comments.push({
        id: String(sub.id || ''), author: String(sub.user?.nickname || ''),
        user_id: String(sub.user?.userId || ''), parent_id: String(row.id || ''),
        content: String(sub.content), likes: Number(sub.likeCount || 0),
      });
    }
  }
  const images = (note.imageList || note.image_list || []).map((item: any) => {
    const list = item.infoList || item.info_list || [];
    return String(list.find((entry: any) => entry.url)?.url || item.url || '');
  }).filter(Boolean);
  const noteIdMatch = String(url).match(/\/(?:explore|discovery\/item)\/([0-9a-zA-Z]{16,32})/);
  const rawTime = note.time ? Number(note.time) : NaN;
  const publishAt = Number.isFinite(rawTime) && rawTime > 0
    ? beijingIso(rawTime > 1e12 ? rawTime : rawTime * 1000)
    : '';
  return {
    note_id: noteIdMatch ? noteIdMatch[1] : String(note.noteId || ''),
    title: String(note.title || ''),
    content: String(note.desc || ''),
    author: String(note.user?.nickname || note.user?.nickName || ''),
    author_id: String(note.user?.userId || note.user?.user_id || ''),
    url: String(url),
    publish_at: publishAt,
    images,
    comments,
    comment_count: Number(data.commentData?.commentCount || 0),
  };
}

export async function fetchNoteContent(url: string): Promise<{ title: string; content: string }> {
  const detail = await fetchNoteDetail(url);
  return { title: detail.title, content: detail.content };
}

export interface CollectedPost {
  note_id: string;
  keyword: string;
  title: string;
  content: string;
  author: string;
  url: string;
  publish_at: string;
  likes: number;
  comments: number;
  collects: number;
  shares: number;
  source: string;
  extra: Record<string, unknown>;
}

let stopped = false;
export function requestStop(): void { stopped = true; }
export function resetStop(): void { stopped = false; }
export function stopRequested(): boolean { return stopped; }

function cardToPost(item: any, keyword: string): CollectedPost | null {
  const card = item?.note_card || item;
  const noteId = String(item?.id || card?.note_id || '');
  const title = String(card?.display_title || card?.title || '');
  const desc = String(card?.desc || '');
  if (!noteId || (!title && !desc)) return null;
  const user = card?.user || {};
  const interact = card?.interact_info || {};
  const observed = new Date();
  const tag = (card?.corner_tag_info || []).find((entry: any) => entry?.type === 'publish_time' && entry?.text);
  const evidence = parseXhsDateLabel(String(tag?.text || ''), observed) || {};
  const token = item?.xsec_token || card?.xsec_token || '';
  const url = `https://www.xiaohongshu.com/explore/${noteId}${token ? `?xsec_token=${encodeURIComponent(token)}&xsec_source=pc_search` : ''}`;
  const publishAt = evidence.publish_time_end || beijingIso(observed);
  return {
    note_id: noteId,
    keyword,
    title,
    content: desc,
    author: String(user?.nickname || user?.nick_name || ''),
    url,
    publish_at: publishAt,
    likes: toInt(interact.liked_count),
    comments: toInt(interact.comment_count),
    collects: toInt(interact.collected_count),
    shares: toInt(interact.shared_count || interact.share_count),
    source: 'xhs_cdp',
    extra: {
      publish_time_known: false,
      user_id: String(user?.user_id || ''),
      note_type: String(card?.type || ''),
      image_urls: [],
      image_count: 0,
      ...evidence,
    },
  };
}

export interface ParsedNote {
  note_id: string;
  title: string;
  content: string;
  author: string;
  url: string;
  images: string[];
  comments: { id: string; author: string; user_id: string; parent_id: string; content: string; likes: number }[];
  comment_count: number;
}

export async function parseNote(url: string, port = 9222): Promise<ParsedNote> {
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const context = browser.contexts()[0] || await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(
      () => !!(window as any).__INITIAL_STATE__ || document.documentElement.innerHTML.includes('__INITIAL_STATE__'),
      null, { timeout: 15000 },
    ).catch(() => {});
    return await page.evaluate(() => {
      let state = (window as any).__INITIAL_STATE__;
      if (!state) {
        const html = document.documentElement.innerHTML;
        const match = html.match(/__INITIAL_STATE__\s*=\s*([\s\S]*?)<\/script>/);
        if (match) {
          try { state = JSON.parse(match[1].replace(/\bundefined\b/g, 'null')); } catch { state = {}; }
        }
      }
      state = state || {};
      const noteData = state.noteData?.data || {};
      const note = noteData.noteData || {};
      const match = String(location.pathname).match(/\/(?:explore|discovery\/item)\/([0-9a-zA-Z]{16,32})/);
      const noteId = match ? match[1] : '';
      const comments: ParsedNote['comments'] = [];
      const rows = noteData.commentData?.comments || [];
      for (const row of rows) {
        if (row?.content) {
          comments.push({
            id: String(row.id || ''), author: String(row.user?.nickname || ''),
            user_id: String(row.user?.userId || ''), parent_id: '', content: String(row.content),
            likes: Number(row.likeCount || 0),
          });
        }
        for (const sub of (row.subComments || []).slice(0, 3)) {
          if (sub?.content) {
            comments.push({
              id: String(sub.id || ''), author: String(sub.user?.nickname || ''),
              user_id: String(sub.user?.userId || ''), parent_id: String(row.id || ''),
              content: String(sub.content), likes: Number(sub.likeCount || 0),
            });
          }
        }
      }
      const images = (note.imageList || note.image_list || []).map((item: any) => {
        const list = item.infoList || item.info_list || [];
        return String(list.find((entry: any) => entry.url)?.url || item.url || '');
      }).filter(Boolean);
      return {
        note_id: noteId,
        title: String(note.title || ''),
        content: String(note.desc || ''),
        author: String(note.user?.nickname || note.user?.nickName || ''),
        url: location.href,
        images,
        comments,
        comment_count: Number(noteData.commentData?.commentCount || 0),
      };
    });
  } finally {
    await page.close().catch(() => {});
  }
}

export async function collectWindow(
  keyword: string, since: Date, limit: number, port = 9222, sort = 'time_descending',
): Promise<{ posts: CollectedPost[]; covered: boolean; reason: string }> {
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const context = browser.contexts()[0] || await browser.newContext();
  const page = await context.newPage();
  const responses: any[] = [];
  let sorted = false;

  await page.route('**/*search/notes*', async (route) => {
    const request = route.request();
    if (request.method() === 'POST' && request.postData()) {
      try {
        const data = JSON.parse(request.postData()!);
        if (data.keyword !== undefined && data.page !== undefined) {
          data.sort = sort;
          sorted = true;
          await route.continue({ postData: JSON.stringify(data) });
          return;
        }
      } catch { /* ignore */ }
    }
    await route.continue();
  });
  page.on('response', async (response) => {
    if (response.url().includes('/search/notes')) {
      try { responses.push(await response.json()); } catch { /* ignore */ }
    }
  });

  const posts: CollectedPost[] = [];
  const seen = new Set<string>();
  let covered = false;
  let reason = '';
  try {
    const url = `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(keyword)}&source=web_explore_feed`;
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(3500);
    for (let step = 0; step < 8; step++) {
      if (stopped) { reason = '用户已停止采集'; break; }
      for (const payload of responses.splice(0)) {
        const data = payload?.data || {};
        for (const item of (data.items || [])) {
          const post = cardToPost(item, keyword);
          if (!post || seen.has(post.note_id)) continue;
          seen.add(post.note_id);
          posts.push(post);
          if (posts.length >= limit) break;
        }
        if (posts.length >= limit) break;
      }
      if (posts.length >= limit) { reason = '达到笔记数量上限，未确认到达时间边界'; break; }
      const ends = posts
        .map((post) => Date.parse(post.extra.publish_time_end ? String(post.extra.publish_time_end) : post.publish_at))
        .filter((value) => Number.isFinite(value))
        .sort((a, b) => b - a);
      if (ends.length >= 3 && ends.slice(-3).every((value) => value < since.getTime())) {
        covered = true;
        break;
      }
      await page.mouse.wheel(0, 1800);
      await page.waitForTimeout(1600);
    }
    if (!reason && !covered) reason = sorted ? '达到翻页上限，未确认到达时间边界' : '未确认小红书已按最新排序返回结果';
  } finally {
    await page.close().catch(() => {});
  }
  return { posts, covered, reason };
}
