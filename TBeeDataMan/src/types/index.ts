export interface DailyViewItem {
  rank: number;
  title: string;
  volume: number;
  positive: string;
  neutral: string;
  negative: string;
  keywords: string;
}

export interface TVStatsItem {
  rank: number;
  title: string;
  network: string;
  buzzScore: string;
  status: string;
}

export interface FundexItem {
  rank: number;
  title: string;
  engTitle: string;
  type: string;
  date: string;
  network: string;
  buzzWorthiness: string;
}

export interface AchikochiItem {
  rank: number;
  title: string;
  points: string;
  actors: string;
  latestEpisode: string;
}

export interface DatasourceItem {
  category: string;
  subcategory: string;
  name: string;
  url: string;
  description: string;
}

export interface HistoryRecord {
  id: string;
  time: string;
  type: string;
  source: string;
  topicId?: string;
  range?: string;
  date?: string;
  count: number;
  status: string;
  error?: string;
  filename?: string;
}

export interface ConfigData {
  proxy: string;
  proxyType: string;
  deepseekApiKey: string;
  theme: string;
}

export interface UpdateInfo {
  version: string;
  releaseDate?: string;
  releaseNotes?: string;
}

export interface UpdateStatus {
  event: string;
}

export interface UpdateProgress {
  percent: number;
  transferred: number;
  total: number;
  bytesPerSecond: number;
}

export interface UpdateError {
  message: string;
}

export interface ProxyTestResult {
  success: boolean;
  statusCode?: number;
  elapsed?: number;
  code?: string;
  error?: string;
}

export interface ProxyTestResults {
  direct: Record<string, ProxyTestResult>;
  proxy: Record<string, ProxyTestResult | null>;
}
