import type {
  DailyViewItem, TVStatsItem, FundexItem, DatasourceItem,
  ProxyTestResults, UpdateInfo, UpdateStatus, UpdateProgress, UpdateError,
} from '../types';

declare global { interface Window { electronAPI: any; } }

const api = window.electronAPI;

// --- Data fetching ---
export async function fetchDailyView(params: { topicId: string; range: string }) {
  const cfg = await api.getConfig();
  return api.fetch({ ...params, proxy: cfg.proxy, proxyType: cfg.proxyType });
}

export async function fetchTVStats(params: { date: string }) {
  const cfg = await api.getConfig();
  return api.tvFetch({ ...params, proxy: cfg.proxy, proxyType: cfg.proxyType });
}

export async function fetchFundex(wcd?: string) {
  const cfg = await api.getConfig();
  return api.fundexFetch({ wcd, proxy: cfg.proxy, proxyType: cfg.proxyType });
}

export async function fetchDatasource(apiKey: string) {
  const cfg = await api.getConfig();
  return api.datasourceFetch({ apiKey, proxy: cfg.proxy, proxyType: cfg.proxyType });
}

// --- Export ---
export async function exportDailyView(items: DailyViewItem[], topicId: string, range: string) {
  return api.exportExcel({ items, topicId, range });
}

export async function exportTVStats(items: TVStatsItem[], date: string) {
  return api.tvExport({ items, date });
}

export async function exportFundex(items: FundexItem[], week?: string) {
  return api.fundexExport({ items, week });
}

export async function exportDatasource(items: DatasourceItem[]) {
  return api.datasourceExport({ items });
}

// --- Config ---
export function getConfig() { return api.getConfig(); }
export function saveConfig(data: any) { return api.saveConfig(data); }

// --- Proxy ---
export function testProxy(proxy: string, proxyType: string): Promise<ProxyTestResults> {
  return api.testProxy({ proxy, proxyType });
}

export function detectProxy(): Promise<{ found: boolean; proxy: { url: string; type: string } | null }> {
  return api.detectProxy();
}

// --- Topics ---
export function getTopics(): Promise<{ id: string; name: string }[]> {
  return api.getTopics();
}

// --- Update ---
export function checkUpdate() { return api.checkUpdate(); }
export function downloadUpdate() { return api.downloadUpdate(); }
export function installUpdate() { return api.installUpdate(); }

export function onUpdateStatus(cb: (data: UpdateStatus) => void) { return api.onUpdateStatus(cb); }
export function offUpdateStatus(handler: any) { api.offUpdateStatus(handler); }
export function onUpdateAvailable(cb: (data: UpdateInfo) => void) { return api.onUpdateAvailable(cb); }
export function offUpdateAvailable(handler: any) { api.offUpdateAvailable(handler); }
export function onUpdateProgress(cb: (data: UpdateProgress) => void) { return api.onUpdateProgress(cb); }
export function offUpdateProgress(handler: any) { api.offUpdateProgress(handler); }
export function onUpdateDownloaded(cb: () => void) { return api.onUpdateDownloaded(cb); }
export function offUpdateDownloaded(handler: any) { api.offUpdateDownloaded(handler); }
export function onUpdateError(cb: (data: UpdateError) => void) { return api.onUpdateError(cb); }
export function offUpdateError(handler: any) { api.offUpdateError(handler); }

export function onFetchProgress(cb: (data: any) => void) { return api.onFetchProgress(cb); }
export function offFetchProgress(handler: any) { api.offFetchProgress(handler); }

// --- Misc ---
export function getVersion(): Promise<{ version: string }> { return api.getVersion(); }
export function getHistory() { return api.getHistory(); }
export function getErrorLog() { return api.getErrorLog(); }
export function clearErrorLog() { return api.clearErrorLog(); }
export function openExternal(url: string) { return api.openExternal(url); }
export function openFile(filepath: string) { return api.openFile(filepath); }
