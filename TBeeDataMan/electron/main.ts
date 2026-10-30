const { app, BrowserWindow, shell, ipcMain, nativeTheme } = require('electron');
const path = require('path');
const axios = require('axios');
const cheerio = require('cheerio');
const ExcelJS = require('exceljs');
const { HttpsProxyAgent } = require('https-proxy-agent');
const { SocksProxyAgent } = require('socks-proxy-agent');
const fs = require('fs');
const updater = require('./updater');

process.on('uncaughtException', (err: Error) => { console.error('[Fatal] Uncaught exception:', err); });
process.on('unhandledRejection', (reason: any) => { console.error('[Fatal] Unhandled rejection:', reason); });

let mainWindow: any = null;
let currentMaterial: 'mica' | 'acrylic' = 'mica';

// ========== DWM window corner rounding (Win11 12px) ==========
function setWindowCorners(hwnd: any, enable: boolean) {
  try {
    if (process.platform !== 'win32') return;
    const { dwmSetWindowAttributeInt } = require('electron-dwm-extras'); // fallback
    // Use raw ffi for DWMWA_WINDOW_CORNER_PREFERENCE = 33, DWMWCP_ROUND = 2
  } catch (e) {
    // Non-blocking: Win11 default rounded corners apply automatically
  }
}

// ========== File paths ==========
const CONFIG_FILE = path.join(__dirname, '..', 'config.json');
const HISTORY_FILE = path.join(__dirname, '..', 'history.json');
const ERROR_LOG_FILE = path.join(__dirname, '..', 'error-log.json');

function loadConfig() {
  try { return fs.existsSync(CONFIG_FILE) ? JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')) : {}; } catch (e) { return {}; }
}
function saveConfig(data: any) { fs.writeFileSync(CONFIG_FILE, JSON.stringify(data, null, 2), 'utf-8'); }
function loadHistory() {
  try { return fs.existsSync(HISTORY_FILE) ? JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf-8')) : []; } catch { return []; }
}
function saveHistory(h: any[]) { fs.writeFileSync(HISTORY_FILE, JSON.stringify(h), 'utf-8'); }
function addHistoryRecord(record: any) {
  const h = loadHistory();
  h.unshift({ id: Date.now().toString(36), time: new Date().toISOString(), ...record });
  if (h.length > 50) h.length = 50;
  saveHistory(h);
}
function loadErrorLog() {
  try { return fs.existsSync(ERROR_LOG_FILE) ? JSON.parse(fs.readFileSync(ERROR_LOG_FILE, 'utf-8')) : []; } catch { return []; }
}
function saveErrorLog(logs: any[]) { fs.writeFileSync(ERROR_LOG_FILE, JSON.stringify(logs), 'utf-8'); }
function addErrorLog(source: string, message: string, stack?: string) {
  const logs = loadErrorLog();
  logs.unshift({ id: Date.now().toString(36), time: new Date().toISOString(), source, message, stack: stack || '' });
  if (logs.length > 100) logs.length = 100;
  saveErrorLog(logs);
}

function getProxyAgent(proxyUrl: string, proxyType: string): any {
  if (!proxyUrl) return null;
  return proxyType === 'socks5' ? new SocksProxyAgent(proxyUrl) : new HttpsProxyAgent(proxyUrl);
}

function detectSystemProxy() {
  try {
    const { execSync } = require('child_process');
    const regOut = execSync('reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyServer 2>nul', { encoding: 'utf8', timeout: 3000 });
    const match = regOut.match(/ProxyServer\s+REG_SZ\s+(.+)/i);
    if (match) {
      const server = match[1].trim();
      const httpMatch = server.match(/https?=([^;]+)/);
      return { url: 'http://' + (httpMatch ? httpMatch[1] : server), type: 'http' };
    }
  } catch (e) { addErrorLog('main:detectSystemProxy', (e as Error).message, (e as Error).stack); }
  return null;
}

// ========== System theme detection ==========
function detectSystemAccentColor() {
  try {
    const { execSync } = require('child_process');
    const regOut = execSync(
      'reg query "HKCU\\Software\\Microsoft\\Windows\\DWM" /v AccentColor 2>nul',
      { encoding: 'utf8', timeout: 2000 }
    );
    const match = regOut.match(/AccentColor\s+REG_DWORD\s+0x([0-9a-fA-F]{8})/i);
    if (match) {
      const abgr = parseInt(match[1], 16);
      const r = abgr & 0xff;
      const g = (abgr >> 8) & 0xff;
      const b = (abgr >> 16) & 0xff;
      return `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`;
    }
  } catch (e) { /* non-blocking */ }
  return null;
}

function isSystemDarkMode() {
  try {
    const { execSync } = require('child_process');
    const regOut = execSync(
      'reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize" /v AppsUseLightTheme 2>nul',
      { encoding: 'utf8', timeout: 2000 }
    );
    const match = regOut.match(/AppsUseLightTheme\s+REG_DWORD\s+0x0+/i);
    return match !== null;
  } catch (e) { return false; }
}

// ========== Topic map ==========
const FALLBACK_TOPIC_MAP = [{ id: '47', name: '娱乐／台剧' }];
let topicCache: any = null;

async function getTopicMap(proxyUrl: string, proxyType: string) {
  if (topicCache && Date.now() < topicCache.expireAt) return topicCache.topicMap;
  try {
    const agent = getProxyAgent(proxyUrl, proxyType);
    const opts: any = { timeout: 15000, headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'zh-TW,zh;q=0.9' } };
    if (agent) { opts.httpsAgent = agent; opts.proxy = false; }
    const res = await axios.get('https://dailyview.tw/top100', opts);
    const $ = cheerio.load(res.data);
    const topics: any[] = [];
    $('a[href*="/top100/topic/"]').each((_i: number, el: any) => {
      const m = ($(el).attr('href') || '').match(/\/top100\/topic\/(\d+)/);
      if (m) { const name = $(el).text().trim().replace(/\s+/g, ' '); if (name && name.length < 30) topics.push({ id: m[1], name }); }
    });
    if (topics.length > 0) { topicCache = { topicMap: topics, expireAt: Date.now() + 30 * 60 * 1000 }; return topics; }
  } catch (e) { addErrorLog('main:getTopicMap', (e as Error).message, (e as Error).stack); }
  return FALLBACK_TOPIC_MAP;
}

// ========== DailyView fetch ==========
async function fetchPage(topicId: string, range: string, page: number, proxyUrl: string, proxyType: string, retry = 0): Promise<string> {
  const url = `https://dailyview.tw/top100/topic/${topicId}?range=${range}&page=${page}`;
  const agent = getProxyAgent(proxyUrl, proxyType);
  const opts: any = { timeout: 30000, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', 'Accept-Language': 'zh-TW,zh;q=0.9' } };
  if (agent) { opts.httpsAgent = agent; opts.proxy = false; }
  try {
    const res = await axios.get(url, opts);
    return res.data;
  } catch (e) {
    if (retry < 2) { await new Promise(r => setTimeout(r, 1000)); return fetchPage(topicId, range, page, proxyUrl, proxyType, retry + 1); }
    throw e;
  }
}

function parseCards(html: string) {
  const items: any[] = [];
  const cleanHtml = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<noscript[\s\S]*?<\/noscript>/gi, '');
  const blocks = cleanHtml.split(/(?=class="[^"]*ItemCard_rank_block[^"]*")/g).filter(b => b.includes('ItemCard_rank_block'));
  for (const block of blocks) {
    if (block.length > 25000) continue;
    const $ = cheerio.load(block);
    const rank = parseInt($('[class*="ItemCard_ranking"]').text().trim()) || 0;
    if (rank < 1 || rank > 100) continue;
    const title = $('[class*="ItemCard_item_title"]').first().text().trim();
    if (!title || title.length > 60 || title.includes('{') || title.includes(';') || title.includes('.css-') || title.includes('.js(')) continue;
    const text = $('body').text().replace(/\s+/g, ' ');
    const volMatch = text.match(/網路聲量\s*([\d,]+)\s*筆/);
    const volume = volMatch ? parseInt(volMatch[1].replace(/,/g, '')) : 0;
    const posMatch = text.match(/正面\s*(\d+)\s*%/);
    const neuMatch = text.match(/中立\s*(\d+)\s*%/);
    const negMatch = text.match(/負面\s*(\d+)\s*%/);
    let keywords = '-';
    const kwMatch = text.match(/熱門關鍵字\s*(.{1,50})/);
    if (kwMatch) {
      let raw = kwMatch[1].trim();
      const ti = raw.search(/[0-9]|首頁|口碑|聲量排行|分析期間|什麼是/);
      if (ti > 0) raw = raw.slice(0, ti).trim();
      else if (ti === 0) raw = '';
      if (raw.length > 0) keywords = raw;
    }
    items.push({ rank, title, volume, positive: posMatch ? posMatch[1] + '%' : '-', neutral: neuMatch ? neuMatch[1] + '%' : '-', negative: negMatch ? negMatch[1] + '%' : '-', keywords });
  }
  return items;
}

async function exportToExcel(items: any[], topicId: string, range: string) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('数据');
  sheet.columns = [
    { header: '排名', key: 'rank', width: 6 }, { header: '名称', key: 'title', width: 40 },
    { header: '网路口碑', key: 'volume', width: 12 }, { header: '正面', key: 'positive', width: 8 },
    { header: '中立', key: 'neutral', width: 8 }, { header: '负面', key: 'negative', width: 8 },
    { header: '热门关键字', key: 'keywords', width: 30 },
  ];
  items.forEach((item, idx) => {
    const row = sheet.addRow(item);
    row.getCell(1).alignment = row.getCell(3).alignment = row.getCell(4).alignment = row.getCell(5).alignment = row.getCell(6).alignment = { horizontal: 'center' };
    if (idx % 2 === 0) row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
  });
  const now = new Date();
  const ds = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}`;
  const filename = `dailyview_话题${topicId}_周榜_${ds}.xlsx`;
  const filepath = path.join(__dirname, '..', filename);
  await workbook.xlsx.writeFile(filepath);
  return { filepath, filename };
}

// ========== TV Stats ==========
async function fetchTVStatsHtml(dateStr: string, proxyUrl: string, proxyType: string) {
  const url = `https://televisionstats.com/top/${dateStr}`;
  const agent = getProxyAgent(proxyUrl, proxyType);
  const opts: any = {
    timeout: 30000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  };
  if (agent) { opts.httpsAgent = agent; opts.proxy = false; }
  const res = await axios.get(url, opts);
  return res.data;
}

function parseTVStatsHtml(html: string) {
  const items: any[] = [];
  try {
    const match = html.match(/__NEXT_DATA__"[^>]*>([^<]+)</);
    if (!match) return items;
    const data = JSON.parse(match[1]);
    const shows = data?.props?.pageProps?.shows;
    if (!Array.isArray(shows)) return items;
    shows.forEach((entry: any, idx: number) => {
      const show = entry.show || {};
      const networks = (show.networks || []).map((n: any) => n.name).join(', ');
      items.push({
        rank: idx + 1,
        title: show.name || '-',
        network: networks || '-',
        buzzScore: entry.value != null ? entry.value.toFixed(1) : '-',
        status: show.in_production ? '播出中' : '已完结',
      });
    });
  } catch (e) { addErrorLog('main:parseTVStatsHtml', (e as Error).message, (e as Error).stack); }
  return items;
}

async function exportTVStatsToExcel(items: any[], date: string) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('数据');
  sheet.columns = [
    { header: '排名', key: 'rank', width: 6 }, { header: '剧名', key: 'title', width: 40 },
    { header: '网络/平台', key: 'network', width: 20 }, { header: '热度分', key: 'buzzScore', width: 10 },
    { header: '状态', key: 'status', width: 10 },
  ];
  items.forEach((item, idx) => {
    const row = sheet.addRow(item);
    row.getCell(1).alignment = { horizontal: 'center' };
    row.getCell(4).alignment = { horizontal: 'center' };
    row.getCell(5).alignment = { horizontal: 'center' };
    if (idx % 2 === 0) row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
  });
  const now = new Date();
  const ds = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}`;
  const filename = `tvstats_${date}_${ds}.xlsx`;
  const filepath = path.join(__dirname, '..', filename);
  await workbook.xlsx.writeFile(filepath);
  return { filepath, filename };
}

// ========== Fundex ==========
// 周编号与源站一致：每年 1-52 周；源站数据最早 2023-W39
function getFundexWeekCode(d = new Date()) {
  const yearStart = new Date(d.getFullYear(), 0, 1);
  const dayOfYear = Math.floor((d.getTime() - yearStart.getTime()) / 86400000);
  const weekNum = Math.min(52, Math.max(1, Math.floor((dayOfYear + ((yearStart.getDay() + 6) % 7)) / 7)));
  return `${d.getFullYear()}${String(weekNum).padStart(2, '0')}`;
}

async function fetchFundexWeek(proxyUrl: string, proxyType: string, wcd: string) {
  const params = { wcd, wtype: 'week', perPage: 100, pageoff: 0, is_ott: 'ott', cat_id: 'cat001', order: 'oqpoint', table: 'tvr_week_rank_nor_ott' };
  const url = 'https://www.fundex.co.kr/select/nowplay.getOqlistNew.do';
  const agent = getProxyAgent(proxyUrl, proxyType);
  const opts: any = {
    timeout: 30000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
      'Accept': 'application/json, text/javascript, */*; q=0.01',
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'Origin': 'https://www.fundex.co.kr', 'Referer': 'https://www.fundex.co.kr/fxmain.do',
    },
  };
  if (agent) { opts.httpsAgent = agent; opts.proxy = false; }
  const qs = new URLSearchParams(); qs.append('param', JSON.stringify(params));
  const res = await axios.post(url, qs.toString(), opts);
  return Array.isArray(res.data) ? res.data : [];
}

async function fetchFundexData(proxyUrl: string, proxyType: string, wcd?: string) {
  if (wcd) return { data: await fetchFundexWeek(proxyUrl, proxyType, wcd), week: wcd };
  const candidates = [getFundexWeekCode(), getFundexWeekCode(new Date(Date.now() - 7 * 86400000))];
  for (const code of candidates) {
    const data = await fetchFundexWeek(proxyUrl, proxyType, code);
    if (data.length > 0) return { data, week: code };
  }
  return { data: [], week: candidates[0] };
}

function parseFundexData(data: any[]) {
  const items: any[] = [];
  try {
    const list = Array.isArray(data) ? data : [];
    for (let i = 0; i < list.length; i++) {
      const row = list[i];
      const sharepoint = (row.cat_sharepoint != null) ? row.cat_sharepoint.toFixed(2) : ((row.total_sharepoint != null) ? row.total_sharepoint.toFixed(2) : '-');
      items.push({
        rank: i + 1, title: row.pjname || '-', engTitle: row.epjname || '-',
        type: (row.cat_id === 'cat001') ? 'DRAMA' : 'NON-DRAMA',
        date: formatFundexDate(row.startday), network: row.class_name || '-',
        buzzWorthiness: sharepoint + '%',
      });
    }
  } catch (e) { addErrorLog('main:parseFundexData', (e as Error).message, (e as Error).stack); }
  return items;
}

function formatFundexDate(d: any) {
  if (!d) return '-'; const s = String(d);
  if (s.length === 8) return s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8);
  if (s.length === 10 && s.includes('-')) return s; return s;
}

async function exportFundexToExcel(items: any[], week?: string) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('数据');
  sheet.columns = [
    { header: '排名', key: 'rank', width: 6 }, { header: '名称', key: 'title', width: 30 },
    { header: '英文名', key: 'engTitle', width: 30 }, { header: '类型', key: 'type', width: 10 },
    { header: '日期', key: 'date', width: 12 }, { header: '平台', key: 'network', width: 16 },
    { header: '话题度', key: 'buzzWorthiness', width: 10 },
  ];
  items.forEach((item, idx) => {
    const row = sheet.addRow(item);
    row.getCell(1).alignment = { horizontal: 'center' };
    row.getCell(7).alignment = { horizontal: 'center' };
    if (idx % 2 === 0) row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
  });
  const now = new Date();
  const ds = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}`;
  const weekPart = week && week.length === 6 ? `${week.slice(0, 4)}W${week.slice(4)}_` : '';
  const filename = `fundex_${weekPart}${ds}.xlsx`;
  const filepath = path.join(__dirname, '..', filename);
  await workbook.xlsx.writeFile(filepath);
  return { filepath, filename };
}

// ========== Achikochi (TVer Japan) ==========
const ACHIKOCHI_URL = 'https://achikochi-data.com/tver_weekly_ranking_view_count_point_ranking_drama/';

async function fetchAchikochiHtml(proxyUrl: string, proxyType: string) {
  const agent = getProxyAgent(proxyUrl, proxyType);
  const opts: any = {
    timeout: 30000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
      'Accept-Language': 'ja,en;q=0.9',
    },
  };
  if (agent) { opts.httpsAgent = agent; opts.proxy = false; }
  const res = await axios.get(ACHIKOCHI_URL, opts);
  return res.data;
}

function parseAchikochiHtml(html: string) {
  const items: any[] = [];
  try {
    const $ = cheerio.load(html);
    // 仅解析第一个排行表格（ranking-table-0）
    const table = $('#ranking-table-0').first();
    if (table.length === 0) return items;
    table.find('tbody tr').each((_i, el) => {
      const tds = $(el).find('td');
      if (tds.length < 3) return;
      const rankText = $(tds.eq(0)).text().trim();
      const rankMatch = rankText.match(/(\d+)\s*位/);
      const rank = rankMatch ? parseInt(rankMatch[1], 10) : 0;
      if (rank < 1) return;
      const td2 = tds.eq(1);
      const title = td2.find('h4').first().text().trim();
      if (!title) return;
      let actors = '-';
      let latestEpisode = '-';
      td2.find('div').each((_d, d) => {
        const t = $(d).text().replace(/\s+/g, ' ').trim();
        if (t.includes('最新回出演者')) {
          actors = t.replace(/最新回出演者\s*[:：]\s*/, '').trim() || '-';
          if (actors.length > 80) actors = actors.slice(0, 80) + '…';
        } else if (t.includes('最新回')) {
          latestEpisode = t.replace(/最新回\s*[:：]\s*/, '').trim() || '-';
          if (latestEpisode.length > 100) latestEpisode = latestEpisode.slice(0, 100) + '…';
        }
      });
      const points = $(tds.eq(2)).text().replace(/[,\s]/g, '').trim() || '-';
      items.push({ rank, title, points, actors, latestEpisode });
    });
  } catch (e) { addErrorLog('main:parseAchikochiHtml', (e as Error).message, (e as Error).stack); }
  return items;
}

async function exportAchikochiToExcel(items: any[]) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('数据');
  sheet.columns = [
    { header: '排名', key: 'rank', width: 6 }, { header: '节目名', key: 'title', width: 30 },
    { header: '点数', key: 'points', width: 10 }, { header: '最新回出演者', key: 'actors', width: 40 },
    { header: '最新回', key: 'latestEpisode', width: 50 },
  ];
  items.forEach((item, idx) => {
    const row = sheet.addRow(item);
    row.getCell(1).alignment = { horizontal: 'center' };
    row.getCell(3).alignment = { horizontal: 'center' };
    if (idx % 2 === 0) row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
  });
  const now = new Date();
  const ds = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}`;
  const filename = `achikochi_${ds}.xlsx`;
  const filepath = path.join(__dirname, '..', filename);
  await workbook.xlsx.writeFile(filepath);
  return { filepath, filename };
}

// ========== DeepSeek AI ==========
async function callDeepSeek(apiKey: string, proxyUrl: string, proxyType: string) {
  const systemPrompt = `你是一个全球影视/娱乐数据源推荐专家。请推荐全球范围内提供影视排行榜、热度指数、收视率等数据的网站。
你必须只返回严格的 JSON，格式如下：
{ "categories": [{ "name": "亚太", "subcategories": [{ "name": "中国大陆", "sites": [{ "name": "网站名称", "url": "https://...", "description": "简短描述（15字以内）" }] }] }] }
分类：亚太（中国大陆、台湾、香港、日本、韩国、印度、泰国、越南、印尼、马来西亚、菲律宾、新加坡）、欧美（美国、英国、法国、德国、意大利、西班牙、加拿大、澳大利亚、俄罗斯、巴西、墨西哥）、非洲（尼日利亚、南非、肯尼亚、埃及）、中东（阿联酋、沙特、土耳其、以色列）。
每个二级分类推荐 1-3 个网站，排除 DailyView、TelevisionStats、Fundex，只推荐有公开排行数据的网站。`;
  const userPrompt = `推荐全球影视/娱乐排行榜数据网站。已有数据源：DailyView（台湾）、TelevisionStats（全球）、Fundex（韩国）。每个二级分类推荐 1-3 个。`;
  const agent = getProxyAgent(proxyUrl, proxyType);
  const opts: any = { timeout: 120000, headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' } };
  if (agent) { opts.httpsAgent = agent; opts.proxy = false; }
  const res = await axios.post('https://api.deepseek.com/chat/completions', {
    model: 'deepseek-v4-flash', messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt }],
    response_format: { type: 'json_object' }, max_tokens: 4096,
  }, opts);
  const content = res.data?.choices?.[0]?.message?.content;
  if (!content) throw new Error('DeepSeek 返回为空');
  return JSON.parse(content);
}

function parseDatasourceRecommendations(aiResult: any) {
  const items: any[] = [];
  try {
    const cats = aiResult.categories || [];
    for (const cat of cats) {
      for (const sub of (cat.subcategories || [])) {
        for (const site of (sub.sites || [])) {
          items.push({ category: cat.name, subcategory: sub.name, name: site.name, url: site.url, description: site.description || '' });
        }
      }
    }
  } catch (e) { addErrorLog('main:parseDatasourceRecommendations', (e as Error).message, (e as Error).stack); }
  return items;
}

async function exportDatasourceToExcel(items: any[]) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('推荐数据源');
  sheet.columns = [
    { header: '一级分类', key: 'category', width: 8 }, { header: '二级分类', key: 'subcategory', width: 12 },
    { header: '网站名称', key: 'name', width: 28 }, { header: '网址', key: 'url', width: 40 },
    { header: '描述', key: 'description', width: 36 },
  ];
  items.forEach((item, idx) => {
    const row = sheet.addRow(item);
    row.getCell(1).alignment = { horizontal: 'center' };
    row.getCell(2).alignment = { horizontal: 'center' };
    if (idx % 2 === 0) row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
  });
  const now = new Date();
  const ds = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}`;
  const filename = `datasource_推荐数据源_${ds}.xlsx`;
  const filepath = path.join(__dirname, '..', filename);
  await workbook.xlsx.writeFile(filepath);
  return { filepath, filename };
}

// ========== IPC Setup ==========
function setupIPC() {
  ipcMain.handle('api:topics', async () => {
    try { const cfg = loadConfig(); return await getTopicMap(cfg.proxy, cfg.proxyType); } catch (e) { return FALLBACK_TOPIC_MAP; }
  });

  ipcMain.handle('api:config:get', () => {
    const c = loadConfig();
    return { proxy: c.proxy || '', proxyType: c.proxyType || 'http', deepseekApiKey: c.deepseekApiKey || '', theme: c.theme || 'light' };
  });

  ipcMain.handle('api:config:save', (_event, data) => {
    const cfg = loadConfig();
    if (data.proxy !== undefined) cfg.proxy = data.proxy;
    if (data.proxyType !== undefined) cfg.proxyType = data.proxyType;
    if (data.deepseekApiKey !== undefined) cfg.deepseekApiKey = data.deepseekApiKey;
    if (data.theme !== undefined) cfg.theme = data.theme;
    saveConfig(cfg);
    return { success: true };
  });

  ipcMain.handle('api:open-external', async (_event, url) => {
    try { shell.openExternal(url); return { success: true }; } catch (e: any) { return { success: false, error: e.message }; }
  });

  ipcMain.handle('api:test-proxy', async (_event, data) => {
    const sites = ['baidu.com', 'dailyview.tw', 'televisionstats.com', 'www.fundex.co.kr'];
    const agent = getProxyAgent(data.proxy || '', data.proxyType || 'http');
    async function testOne(url: string, useProxy: boolean) {
      const opts: any = { timeout: 8000, headers: { 'User-Agent': 'Mozilla/5.0' } };
      if (useProxy && agent) { opts.httpsAgent = agent; opts.proxy = false; }
      const start = Date.now();
      try { const rsp = await axios.get(url, opts); return { success: true, statusCode: rsp.status, elapsed: Date.now() - start }; }
      catch (err: any) { return { success: false, code: err.code, error: err.message }; }
    }
    const direct: any = {}, proxy: any = {};
    for (const site of sites) {
      const url = `https://${site}`;
      direct[site] = await testOne(url, false);
      if (agent) { proxy[site] = await testOne(url, true); } else { proxy[site] = null; }
    }
    return { direct, proxy };
  });

  ipcMain.handle('api:detect-proxy', () => { const p = detectSystemProxy(); return { found: !!p, proxy: p }; });

  // ========== System theme & window material ==========
  ipcMain.handle('api:system-theme', () => ({
    dark: isSystemDarkMode(),
    accent: detectSystemAccentColor(),
  }));

  ipcMain.handle('window:setMaterial', (_event, material: 'mica' | 'acrylic') => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.setBackgroundMaterial(material);
        currentMaterial = material;
        return { success: true };
      } catch (e: any) { return { success: false, error: e.message }; }
    }
    return { success: false };
  });

  // ========== Window controls ==========
  ipcMain.handle('window:minimize', () => { if (mainWindow) mainWindow.minimize(); });
  ipcMain.handle('window:maximize', () => {
    if (mainWindow) { mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize(); return mainWindow.isMaximized(); }
    return false;
  });
  ipcMain.handle('window:close', () => { if (mainWindow) mainWindow.close(); });
  ipcMain.handle('window:isMaximized', () => mainWindow ? mainWindow.isMaximized() : false);

  ipcMain.handle('api:history', () => loadHistory());
  ipcMain.handle('api:version', () => {
    try {
      const pkg = require(path.join(__dirname, '..', 'package.json'));
      let changelog: string[] = [];
      try {
        const v = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'version.json'), 'utf-8'));
        changelog = Array.isArray(v.changelog) ? v.changelog : [];
      } catch {}
      return { version: pkg.version || '1.0.0', changelog };
    }
    catch { return { version: '1.0.0', changelog: [] }; }
  });

  ipcMain.handle('api:check-update', async () => {
    try { await updater.checkForUpdate(); return { requested: true }; } catch (err: any) { return { error: err.message }; }
  });
  ipcMain.handle('api:download-update', async () => {
    try { await updater.downloadUpdate(); return { success: true }; } catch (err: any) { return { success: false, error: err.message }; }
  });
  ipcMain.handle('api:install-update', () => { updater.quitAndInstall(); return { success: true }; });

  ipcMain.handle('api:fetch', async (_event, params) => {
    const { topicId = '47', range = '7', proxy, proxyType } = params;
    const cfg = loadConfig(); const pUrl = proxy || cfg.proxy || ''; const pType = proxyType || cfg.proxyType || 'http';
    const allItems: any[] = [];
    for (let page = 1; page <= 10; page++) {
      const html = await fetchPage(topicId, range, page, pUrl, pType);
      const items = parseCards(html);
      if (items.length === 0) break;
      allItems.push(...items);
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('fetch:progress', { page, count: items.length, runningTotal: allItems.length, items });
      if (page > 1) await new Promise(r => setTimeout(r, 500));
    }
    addHistoryRecord({ type: 'fetch', source: '台湾', topicId, range, count: allItems.length, status: 'success' });
    return { success: true, count: allItems.length, items: allItems };
  });

  ipcMain.handle('api:tv:fetch', async (_event, params) => {
    const { date, proxy, proxyType } = params;
    const cfg = loadConfig(); const pUrl = proxy || cfg.proxy || ''; const pType = proxyType || cfg.proxyType || 'http';
    try {
      const html = await fetchTVStatsHtml(date, pUrl, pType); const items = parseTVStatsHtml(html);
      addHistoryRecord({ type: 'fetch', source: '欧美', date, count: items.length, status: 'success' });
      return { success: true, count: items.length, items };
    } catch (err: any) {
      addHistoryRecord({ type: 'fetch', source: '欧美', date, count: 0, status: 'failed', error: err.message });
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('api:tv:export', async (_event, params) => {
    try { const result = await exportTVStatsToExcel(params.items || [], params.date || ''); addHistoryRecord({ type: 'export', source: '欧美', date: params.date, count: (params.items || []).length, status: 'success', filename: result.filename }); return { success: true, ...result }; }
    catch (err: any) { addHistoryRecord({ type: 'export', source: '欧美', status: 'failed', error: err.message }); return { success: false, error: err.message }; }
  });

  ipcMain.handle('api:export', async (_event, params) => {
    try { const result = await exportToExcel(params.items || [], params.topicId || '47', params.range || '7'); addHistoryRecord({ type: 'export', source: '台湾', topicId: params.topicId || '47', range: params.range || '7', count: (params.items || []).length, status: 'success', filename: result.filename }); return { success: true, ...result }; }
    catch (err: any) { addHistoryRecord({ type: 'export', source: '台湾', status: 'failed', error: err.message }); return { success: false, error: err.message }; }
  });

  ipcMain.handle('api:fundex:fetch', async (_event, params) => {
    const { proxy, proxyType } = params; const cfg = loadConfig(); const pUrl = proxy || cfg.proxy || ''; const pType = proxyType || cfg.proxyType || 'http';
    try { const { data, week } = await fetchFundexData(pUrl, pType, params.wcd); const items = parseFundexData(data); addHistoryRecord({ type: 'fetch', source: '韩国', count: items.length, status: 'success', date: week }); return { success: true, count: items.length, items, week }; }
    catch (err: any) { addHistoryRecord({ type: 'fetch', source: '韩国', count: 0, status: 'failed', error: err.message }); return { success: false, error: err.message }; }
  });

  ipcMain.handle('api:fundex:export', async (_event, params) => {
    try { const result = await exportFundexToExcel(params.items || [], params.week); addHistoryRecord({ type: 'export', source: '韩国', count: (params.items || []).length, status: 'success', filename: result.filename, date: params.week }); return { success: true, ...result }; }
    catch (err: any) { addHistoryRecord({ type: 'export', source: '韩国', status: 'failed', error: err.message }); return { success: false, error: err.message }; }
  });

  ipcMain.handle('api:achikochi:fetch', async (_event, params) => {
    const { proxy, proxyType } = params; const cfg = loadConfig(); const pUrl = proxy || cfg.proxy || ''; const pType = proxyType || cfg.proxyType || 'http';
    try {
      const html = await fetchAchikochiHtml(pUrl, pType); const items = parseAchikochiHtml(html);
      addHistoryRecord({ type: 'fetch', source: '日本', count: items.length, status: 'success' });
      return { success: true, count: items.length, items };
    } catch (err: any) {
      addHistoryRecord({ type: 'fetch', source: '日本', count: 0, status: 'failed', error: err.message });
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('api:achikochi:export', async (_event, params) => {
    try { const result = await exportAchikochiToExcel(params.items || []); addHistoryRecord({ type: 'export', source: '日本', count: (params.items || []).length, status: 'success', filename: result.filename }); return { success: true, ...result }; }
    catch (err: any) { addHistoryRecord({ type: 'export', source: '日本', status: 'failed', error: err.message }); return { success: false, error: err.message }; }
  });

  ipcMain.handle('api:datasource:fetch', async (_event, params) => {
    const { apiKey, proxy, proxyType } = params; const cfg = loadConfig(); const pUrl = proxy || cfg.proxy || ''; const pType = proxyType || cfg.proxyType || 'http';
    if (!apiKey) return { success: false, error: '请先配置 DeepSeek API Key' };
    try { const aiResult = await callDeepSeek(apiKey, pUrl, pType); const items = parseDatasourceRecommendations(aiResult); addHistoryRecord({ type: 'fetch', source: '推荐数据源', count: items.length, status: 'success' }); return { success: true, count: items.length, items, raw: aiResult }; }
    catch (err: any) { addHistoryRecord({ type: 'fetch', source: '推荐数据源', count: 0, status: 'failed', error: err.message }); return { success: false, error: err.message }; }
  });

  ipcMain.handle('api:datasource:export', async (_event, params) => {
    try { const result = await exportDatasourceToExcel(params.items || []); addHistoryRecord({ type: 'export', source: '推荐数据源', count: (params.items || []).length, status: 'success', filename: result.filename }); return { success: true, ...result }; }
    catch (err: any) { addHistoryRecord({ type: 'export', source: '推荐数据源', status: 'failed', error: err.message }); return { success: false, error: err.message }; }
  });

  ipcMain.handle('api:open-file', async (_event, filepath) => {
    try { if (filepath && fs.existsSync(filepath)) shell.showItemInFolder(filepath); return { success: true }; } catch (e: any) { return { success: false, error: e.message }; }
  });
  ipcMain.handle('api:open-history-file', async (_event, filename) => {
    try { const fp = path.join(app.getPath('userData'), 'data', filename); if (fs.existsSync(fp)) shell.showItemInFolder(fp); return { success: true }; } catch (e: any) { return { success: false, error: e.message }; }
  });
  ipcMain.handle('api:error-log:get', () => loadErrorLog());
  ipcMain.handle('api:error-log:clear', () => { saveErrorLog([]); return { success: true }; });
}

// ========== Window ==========
function createWindow() {
  const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;

  mainWindow = new BrowserWindow({
    width: 1280, height: 860, minWidth: 960, minHeight: 640,
    title: '蜜蜂数据',
    // ---------- Win11 Frameless ----------
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#1a1a24',
    roundedCorners: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false,
    },
    icon: path.join(__dirname, '..', 'resources', 'icon.ico'),
  });

  mainWindow.setMenuBarVisibility(false);

  mainWindow.on('maximize', () => { mainWindow.webContents.send('window:maximizeChange', true); });
  mainWindow.on('unmaximize', () => { mainWindow.webContents.send('window:maximizeChange', false); });

  if (VITE_DEV_SERVER_URL) { mainWindow.loadURL(VITE_DEV_SERVER_URL); }
  else { mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html')); }

  mainWindow.webContents.setWindowOpenHandler(({ url }: { url: string }) => { shell.openExternal(url); return { action: 'deny' }; });
  mainWindow.on('closed', () => { mainWindow = null; app.quit(); process.exit(0); });
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) { app.quit(); } else {
  app.on('second-instance', () => { if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); } });
  app.whenReady().then(() => { setupIPC(); createWindow(); updater.setupAutoUpdater(mainWindow); });
  app.on('window-all-closed', () => { app.quit(); process.exit(0); });
}

export {};
