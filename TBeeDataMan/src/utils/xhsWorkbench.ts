import { useCallback, useEffect, useState } from 'react';

export type Followup = 'pending' | 'replied' | 'resolved';
export const followupLabel: Record<Followup, string> = { pending: '待处理', replied: '已回复', resolved: '已解决' };
export const followupColor: Record<Followup, string> = { pending: 'orange', replied: 'blue', resolved: 'teal' };
export const runLabel: Record<string, string> = {
  running: '采集中', finished: '范围已覆盖', partial: '部分完成', failed: '未完成', interrupted: '已中断',
};
export const runColor: Record<string, string> = { running: 'blue', finished: 'teal', partial: 'orange', failed: 'red', interrupted: 'orange' };
export const sentimentLabel: Record<string, string> = { positive: '正面', neutral: '中性', negative: '负面' };
export const sentimentColor: Record<string, string> = { positive: 'teal', neutral: 'gray', negative: 'red' };
export const xhsTime = (value?: string | null) => value ? value.slice(0, 16).replace('T', ' ') : '—';

export function xhsPublishedTime(note: Pick<XhsNote, 'publish_at' | 'publish_date' | 'publish_time_known' | 'publish_time_end'>) {
  if (note.publish_time_known !== false && note.publish_at) return xhsTime(note.publish_at);
  if (note.publish_date) return note.publish_date;
  if (note.publish_time_end) return `约 ${xhsTime(note.publish_time_end)}`;
  return '未获取';
}

export interface XhsComment {
  id: string; author: string; content: string; parent_id?: string; publish_at?: string; official?: string;
}
export interface XhsAiReview {
  state: 'finished' | 'partial' | 'failed'; recommendation?: 'keep' | 'noise' | 'uncertain';
  sentiment?: string; previous_sentiment: string; confirmed_sentiment?: string;
  reason?: string; sentiment_reason?: string; body_evidence?: string;
  image_evidence?: { image: number; text: string }[];
  original: boolean; images: number; comments: number; comments_synced: boolean;
  comment_limit: number; comment_total?: number; warnings: string[]; at: string;
}
export interface XhsAiJob {
  id?: string; state: 'idle' | 'running' | 'finished' | 'failed'; candidate_ids?: number[];
  total: number; done: number; pending?: number; unconfirmed?: number; phase?: string; error?: string;
  current?: { id: number; title: string };
  items?: { id: number; title: string; state: XhsAiReview['state']; reason?: string }[];
}
export type XhsAiResultItem = Pick<XhsNote, 'id' | 'run_id' | 'review_kind' | 'keyword' | 'title' | 'url' | 'sentiment' | 'ai_review'> & {
  outcome?: string;
};
export interface XhsNote {
  id: number; note_id?: string; title: string; content: string; author: string; author_id?: string; url?: string;
  publish_at?: string; publish_date?: string; publish_time_end?: string; publish_time_known?: boolean; collected_at?: string;
  keyword?: string; projects?: string[];
  official?: string; sentiment?: string; followup: Followup; comments?: number; comments_preview?: XhsComment[];
  ai_review?: XhsAiReview; image_urls?: string[]; extra?: { image_urls?: string[]; comments_preview?: XhsComment[] };
  comments_synced_count?: number; comments_synced_at?: string;
  content_fetched?: boolean; content_fetched_at?: string;
  followup_events?: { status: Followup; at: string; evidence?: XhsComment }[];
  comment_sync?: { state: string; post_ids: number[]; errors: string[] };
  run_id?: string; review_kind?: string;
  guidance?: { recommendation?: string; sentiment?: string; rule?: string; reason?: string; ai_review?: XhsAiReview };
}
export interface XhsKeyword { word: string; enabled: boolean; trusted: boolean; project: string; last_collected?: string }
export interface XhsAccount { id: string; profile: string; name: string; project: string; enabled: boolean }
export interface XhsCounts { total: number; negative: number; unhandled: number }
export interface XhsBucket { start: string; end: string; count: number; negative: number }
export interface XhsProject { name: string; recent: XhsCounts; lifetime: XhsCounts; trend: XhsBucket[] }
export interface XhsCoverage {
  project: string; term: string; since: string; until: string; previous?: string;
  checkpoint?: string; state: string; reason?: string;
  ingested?: number; pending?: number; ignored?: number; total?: number;
  ignored_time?: number; ignored_relevance?: number; ignored_manual?: number; duplicates?: number;
}
export interface XhsRun {
  id: string; state: string; range: string; phase?: string; target?: string;
  since?: string; until?: string; started_at: string; finished_at?: string; total?: number; collected?: number;
  new_candidates?: number; ingested?: number; excluded?: number; pending?: number; coverage?: XhsCoverage[]; retry_of?: string;
  errors?: string[]; warnings?: string[];
}
export interface XhsDashboardData {
  projects: XhsProject[]; latest?: XhsRun; running: boolean; pending: number; priority?: XhsNote;
  last_success?: { finished_at: string };
}
export interface XhsPage<T> { items: T[]; total: number }

export async function xhs<T>(operation: string, payload?: Record<string, unknown>): Promise<T> {
  if (typeof window.electronAPI?.xhsWorkbench !== 'function') {
    throw new Error('桌面窗口仍在使用旧版接口，请退出并重新打开蜜蜂数据。');
  }
  const result = await window.electronAPI.xhsWorkbench(operation, payload);
  if (!result?.success) throw new Error(result?.error || '请求失败，请重试。');
  return result.data as T;
}

export function xhsNotesPath(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  return '/xhs/notes?' + search;
}

export function useXhsResource<T>(operation: string, params: Record<string, unknown> = {}, poll = 0) {
  const query = JSON.stringify(params);
  const key = operation + query;
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  const [result, setResult] = useState<{ key: string; data?: T; error?: string }>({ key: '' });
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const data = await xhs<T>(operation, JSON.parse(query));
        if (active) setResult({ key, data });
      } catch (error) {
        if (active) setResult((old) => ({
          key, data: old.key === key ? old.data : undefined, error: (error as Error).message,
        }));
      } finally {
        if (active && poll) timer = setTimeout(load, poll);
      }
    }
    void load();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [key, operation, poll, query, revision]);
  return {
    data: result.key === key ? result.data : undefined,
    error: result.key === key ? result.error : undefined,
    reload,
  };
}
