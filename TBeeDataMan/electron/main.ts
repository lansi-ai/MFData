const { app, BrowserWindow, shell, ipcMain, nativeTheme } = require('electron');
const path = require('path');
const axios = require('axios');
const cheerio = require('cheerio');
const ExcelJS = require('exceljs');
const { HttpsProxyAgent } = require('https-proxy-agent');
const { SocksProxyAgent } = require('socks-proxy-agent');
const { spawn } = require('child_process');
const fs = require('fs');
const updater = require('./updater');
const { initXhsStore } = require('./xhsStore');
const { localWorkbench, LOCAL_READ_OPS, localCollect, localStop, localSaveKeywords,
  localSyncComments, localAiStart, localAiStatus, localAiResults, localDecide } = require('./xhsLocal');

process.on('uncaughtException', (err: Error) => { console.error('[Fatal] Uncaught exception:', err); });
process.on('unhandledRejection', (reason: any) => { console.error('[Fatal] Unhandled rejection:', reason); });

let mainWindow: any = null;
let currentMaterial: 'mica' | 'acrylic' = 'mica';

// ========== XHS module ==========
let xhsProcess: any = null;
let xhsServiceProcess: any = null;
let xhsServicePromise: Promise<{ ok: boolean; error?: string }> | null = null;
let xhsServiceLogs: string[] = [];
const XHS_DEFAULT_SERVER = 'https://59.110.28.245:8443';
const XHS_DEFAULT_TOKEN = 'QnWKQs71iy-kaULxlxZsGlyArkfmNeUH';
const XHS_DEFAULT_PROJECT = 'E:\\Projects\\XHSYQ';
const XHS_DEFAULT_PORT = 18010;

function getXhsConfig() {
  const c = loadConfig();
  return {
    mode: String(c.xhsMode || 'local'),
    server: String(c.xhsServer || XHS_DEFAULT_SERVER).replace(/\/$/, ''),
    token: String(c.xhsToken || XHS_DEFAULT_TOKEN),
    project: String(c.xhsProjectPath || XHS_DEFAULT_PROJECT),
    maxTerms: Number(c.xhsMaxTerms || 10),
    localPort: Number(c.xhsLocalPort || XHS_DEFAULT_PORT),
    keywords: String(c.xhsKeywords || ''),
    limit: Number(c.xhsLimit || 30),
    intervalMinutes: Number(c.xhsIntervalMinutes || 30),
    llmApiKey: String(c.llmApiKey || ''),
    llmBaseUrl: String(c.llmBaseUrl || ''),
    llmModel: String(c.llmModel || ''),
    profilePath: String(c.xhsProfilePath || path.join(
      process.env.USERPROFILE || process.env.HOME || '', '.xhsyq_one_click',
    )),
  };
}

async function ensureXhsService(): Promise<{ ok: boolean; error?: string }> {
  const cfg = getXhsConfig();
  return { ok: true };
  const port = cfg.localPort;
  const base = `http://127.0.0.1:${port}`;
  const healthy = async () => {
    try { const res = await axios.get(base + '/api/health', { timeout: 1200 }); return res.status === 200; } catch { return false; }
  };
  if (await healthy()) return { ok: true };
  if (xhsServicePromise) return xhsServicePromise;

  xhsServicePromise = (async () => {
    if (!fs.existsSync(path.join(cfg.project, 'app', 'main.py'))) {
      return { ok: false, error: `找不到本机后端：${path.join(cfg.project, 'app', 'main.py')}` };
    }
    const python = process.platform === 'win32' ? 'python' : 'python3';
    const env: any = { ...process.env, PYTHONUNBUFFERED: '1', XHS_MANUAL_ONLY: '1' };
    env.XHS_SYNC_URL = cfg.server;
    env.XHS_SYNC_TOKEN = cfg.token;
    if (cfg.llmApiKey) env.LLM_API_KEY = cfg.llmApiKey;
    if (cfg.llmBaseUrl) env.LLM_BASE_URL = cfg.llmBaseUrl;
    if (cfg.llmModel) env.LLM_MODEL = cfg.llmModel;
    const child = spawn(python, [
      '-m', 'uvicorn', 'app.main:app',
      '--host', '127.0.0.1', '--port', String(port),
    ], {
      cwd: cfg.project,
      windowsHide: true,
      env,
    });
    xhsServiceProcess = child;
    const capture = (d: any) => {
      const text = d.toString('utf8');
      xhsServiceLogs.push(text);
      if (xhsServiceLogs.length > 200) xhsServiceLogs.shift();
    };
    child.stdout.on('data', capture);
    child.stderr.on('data', capture);
    child.on('exit', () => { xhsServiceProcess = null; });
    child.on('error', (err: any) => {
      xhsServiceLogs.push(`[spawn error] ${err.message}\n`);
      xhsServiceProcess = null;
    });
    for (let i = 0; i < 80; i++) {
      if (await healthy()) return { ok: true };
      await sleep(500);
    }
    return { ok: false, error: '本机服务启动超时，请检查 Python 环境和项目路径' };
  })();

  try {
    return await xhsServicePromise;
  } finally {
    xhsServicePromise = null;
  }
}

async function xhsLocalGet(port: number, apiPath: string) {
  const res = await axios.get(`http://127.0.0.1:${port}${apiPath}`, { timeout: 20000 });
  return res.data;
}

async function xhsGet(server: string, token: string, apiPath: string) {
  const res = await axios.get(server + apiPath, {
    headers: { 'X-Import-Token': token },
    timeout: 20000,
  });
  return res.data;
}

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
function getTVStatsUrl(dateStr: string) {
  return `https://televisionstats.com/top/${dateStr}`;
}

async function fetchTVStatsHtml(dateStr: string, proxyUrl: string, proxyType: string) {
  const url = getTVStatsUrl(dateStr);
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
    const pageProps = data?.props?.pageProps || {};
    // 旧版结构：pageProps.shows
    if (Array.isArray(pageProps.shows)) {
      pageProps.shows.forEach((entry: any, idx: number) => {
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
      return items;
    }
    // 新版结构：pageProps.o.rows
    const rows = pageProps.o?.rows;
    if (Array.isArray(rows)) {
      rows.forEach((row: any, idx: number) => {
        items.push({
          rank: row.rank != null ? row.rank : idx + 1,
          title: row.name || '-',
          network: row.network?.name || '-',
          buzzScore: row.value != null ? Number(row.value).toFixed(1) : '-',
          status: row.why ? String(row.why) : '-',
        });
      });
    }
  } catch (e) { addErrorLog('main:parseTVStatsHtml', (e as Error).message, (e as Error).stack); }
  return items;
}

// ========== TV Stats: Cloudflare 人机验证（系统浏览器） ==========
function isCloudflareChallenge(html: string) {
  return typeof html === 'string' && (
    html.includes('challenge-platform') ||
    html.includes('Cf-Mitigated') ||
    /<title>\s*(Just a moment|请稍候|正在进行安全验证)/i.test(html)
  );
}

function findSystemBrowser() {
  const programFiles = process.env['ProgramFiles'] || 'C:\\Program Files';
  const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const localAppData = process.env['LOCALAPPDATA'] || '';
  const candidates = [
    path.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(programFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(programFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ];
  for (const p of candidates) {
    try { if (p && fs.existsSync(p)) return { path: p }; } catch {}
  }
  return null;
}

let tvstatsBrowser: { port: number; child: any } | null = null;
let cdpSeq = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getCdpPageTarget(port: number) {
  const doFetch: any = (globalThis as any).fetch;
  const res = await doFetch(`http://127.0.0.1:${port}/json/list`);
  if (!res.ok) throw new Error('CDP not ready');
  const list: any[] = await res.json();
  return list.find((t) => t.type === 'page') || null;
}

function readDevToolsPort(profileDir: string): number | null {
  try {
    const file = path.join(profileDir, 'DevToolsActivePort');
    if (!fs.existsSync(file)) return null;
    const port = parseInt(fs.readFileSync(file, 'utf-8').split('\n')[0].trim(), 10);
    return Number.isFinite(port) ? port : null;
  } catch { return null; }
}

async function ensureTVStatsBrowser(url: string) {
  const browser = findSystemBrowser();
  if (!browser) throw new Error('未找到 Chrome 或 Edge，请先安装浏览器后重试');
  const profileDir = path.join(app.getPath('userData'), 'tvstats-browser');
  fs.mkdirSync(profileDir, { recursive: true });

  // 已有实例仍可连接则直接复用（保留此前通过的验证状态）
  if (tvstatsBrowser && tvstatsBrowser.child.exitCode === null) {
    try { if (await getCdpPageTarget(tvstatsBrowser.port)) return tvstatsBrowser; } catch {}
  }

  // 固定端口会与已运行实例冲突，交给 Chrome 自选并读取 DevToolsActivePort
  const child = spawn(browser.path, [
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-blink-features=AutomationControlled',
    url,
  ], { stdio: 'ignore', windowsHide: false });

  for (let i = 0; i < 40; i++) {
    const port = readDevToolsPort(profileDir);
    if (port) {
      try {
        if (await getCdpPageTarget(port)) {
          tvstatsBrowser = { port, child };
          return tvstatsBrowser;
        }
      } catch {}
    }
    await sleep(500);
  }
  throw new Error('浏览器启动超时，请关闭可能残留的验证浏览器后重试');
}

function cdpRequest(ws: any, method: string, params: any = {}, timeoutMs = 10000): Promise<any> {
  return new Promise((resolve, reject) => {
    const id = ++cdpSeq;
    const timer = setTimeout(() => {
      ws.removeEventListener('message', onMsg);
      reject(new Error('浏览器响应超时'));
    }, timeoutMs);
    const onMsg = (e: any) => {
      let msg: any; try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.id !== id) return;
      clearTimeout(timer);
      ws.removeEventListener('message', onMsg);
      if (msg.error) reject(new Error(msg.error.message || 'CDP 调用失败'));
      else resolve(msg.result);
    };
    ws.addEventListener('message', onMsg);
    try { ws.send(JSON.stringify({ id, method, params })); }
    catch {
      clearTimeout(timer);
      ws.removeEventListener('message', onMsg);
      reject(new Error('验证窗口已关闭，请重试'));
    }
  });
}

async function cdpEval(ws: any, expression: string) {
  const res = await cdpRequest(ws, 'Runtime.evaluate', { expression, returnByValue: true });
  return res?.result?.value;
}

const TVSTATS_HOME = 'https://televisionstats.com/';

async function connectTVStatsBrowser(onProgress: (msg: string) => void) {
  const WebSocketCtor: any = (globalThis as any).WebSocket;
  if (!WebSocketCtor) throw new Error('当前运行环境不支持浏览器调试通道');
  onProgress('源站要求人机验证，正在打开浏览器…');
  const { port } = await ensureTVStatsBrowser(TVSTATS_HOME);

  let target: any = null;
  for (let i = 0; i < 40 && !target; i++) {
    try { target = await getCdpPageTarget(port); } catch {}
    if (!target) await sleep(500);
  }
  if (!target) throw new Error('浏览器启动超时，请关闭可能残留的验证浏览器后重试');

  const ws: any = new WebSocketCtor(target.webSocketDebuggerUrl);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener('open', () => resolve());
    ws.addEventListener('error', () => reject(new Error('无法连接浏览器调试端口')));
  });

  try {
    await cdpRequest(ws, 'Page.bringToFront', {}, 5000).catch(() => {});
    // 先访问首页完成 Cloudflare 验证：该站点对干净会话直接访问日期页会一直停在挑战页
    await cdpRequest(ws, 'Page.navigate', { url: TVSTATS_HOME }, 15000);
    onProgress('正在通过源站安全验证，首次约需 10–20 秒…');
    const warmDeadline = Date.now() + 90000;
    let warmed = false;
    while (Date.now() < warmDeadline) {
      if (ws.readyState !== 1) throw new Error('验证窗口已关闭，请重试');
      const info = await cdpEval(ws, `({
        href: location.href,
        ready: document.readyState,
        hasNext: !!document.querySelector('#__NEXT_DATA__'),
      })`).catch(() => null);
      if (info && info.href.startsWith(TVSTATS_HOME) && info.ready !== 'loading' && info.hasNext) { warmed = true; break; }
      await sleep(1500);
    }
    onProgress(warmed ? '验证已通过' : '请在浏览器窗口点击「验证您是真人」，完成后会自动继续…');
    return ws;
  } catch (e) {
    try { ws.close(); } catch {}
    throw e;
  }
}

async function readVerifiedPage(ws: any, url: string, waitMs = 180000) {
  await cdpRequest(ws, 'Page.navigate', { url }, 15000);
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    if (ws.readyState !== 1) throw new Error('验证窗口已关闭，请重试');
    const info = await cdpEval(ws, `({
      href: location.href,
      ready: document.readyState,
      hasNext: !!document.querySelector('#__NEXT_DATA__'),
      notFound: /Page Not Found/i.test(document.title),
    })`).catch(() => null);
    // 必须等导航真正落到目标页，避免读到上一页
    if (info && info.href.startsWith(url) && info.ready !== 'loading' && info.hasNext) {
      if (info.notFound) return { html: '', notFound: true };
      const html = await cdpEval(ws, 'document.documentElement.outerHTML');
      if (typeof html === 'string' && html.length > 0) return { html, notFound: false };
    }
    await sleep(1500);
  }
  throw new Error('等待人机验证超时，请重试');
}

async function fetchTVStatsViaBrowser(url: string, onProgress: (msg: string) => void) {
  const ws = await connectTVStatsBrowser(onProgress);
  try {
    onProgress('正在读取榜单…');
    const res = await readVerifiedPage(ws, url);
    if (res.notFound) throw new Error('该日期源站暂无数据（数据可能延迟更新），请换一个更早的日期');
    return res.html;
  } finally {
    try { ws.close(); } catch {}
  }
}

function getMonthDates(month: string) {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) throw new Error('月份格式不正确');
  const days = new Date(y, m, 0).getDate();
  return Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

async function fetchTVStatsMonth(month: string, onProgress: (msg: string) => void) {
  const dates = getMonthDates(month);
  const ws = await connectTVStatsBrowser(onProgress);
  const days: any[] = [];
  try {
    for (let i = 0; i < dates.length; i++) {
      const date = dates[i];
      onProgress(`正在抓取 ${date}（${i + 1}/${dates.length}）…`);
      try {
        const res = await readVerifiedPage(ws, getTVStatsUrl(date), 60000);
        if (res.notFound) {
          days.push({ date, ok: false, error: '暂无数据' });
        } else {
          const items = parseTVStatsHtml(res.html);
          days.push(items.length
            ? { date, ok: true, count: items.length, items }
            : { date, ok: false, error: '解析不到数据' });
        }
      } catch (e: any) {
        days.push({ date, ok: false, error: e.message });
      }
      await sleep(600);
    }
  } finally {
    try { ws.close(); } catch {}
  }
  return days;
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

async function exportTVStatsMonthToExcel(month: string, days: any[]) {
  const workbook = new ExcelJS.Workbook();
  const headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8ECFE' } };
  const stripeFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F8FC' } };
  const styleHeader = (sheet: any) => {
    sheet.getRow(1).eachCell((c: any) => {
      c.font = { bold: true };
      c.fill = headerFill;
      c.alignment = { horizontal: 'center', vertical: 'middle' };
    });
  };

  const sum = workbook.addWorksheet('汇总');
  sum.columns = [
    { header: '日期', key: 'date', width: 14 }, { header: '条数', key: 'count', width: 8 },
    { header: '榜一', key: 'top', width: 40 }, { header: '榜一热度', key: 'score', width: 12 },
    { header: '平台', key: 'network', width: 20 }, { header: '备注', key: 'note', width: 18 },
  ];
  styleHeader(sum);
  for (const d of days) {
    const top = (d.items || [])[0] || {};
    sum.addRow([
      d.date,
      d.count || 0,
      d.ok ? (top.title || '') : '',
      d.ok && top.buzzScore ? Number(top.buzzScore) : '',
      d.ok ? (top.network || '') : '',
      d.ok ? '' : (d.error || ''),
    ]);
  }
  sum.views = [{ state: 'frozen', ySplit: 1 }];

  const valid = days.filter((d) => d.ok && Array.isArray(d.items) && d.items.length > 0);
  for (const d of valid) {
    const sheet = workbook.addWorksheet(d.date);
    sheet.columns = [
      { header: '排名', key: 'rank', width: 6 }, { header: '剧名', key: 'title', width: 40 },
      { header: '平台', key: 'network', width: 22 }, { header: '热度分', key: 'buzzScore', width: 10 },
      { header: '备注', key: 'status', width: 26 },
    ];
    styleHeader(sheet);
    d.items.forEach((item: any, idx: number) => {
      const row = sheet.addRow(item);
      row.getCell(1).alignment = { horizontal: 'center' };
      row.getCell(4).alignment = { horizontal: 'center' };
      if (idx % 2 === 1) row.eachCell((c: any) => { c.fill = stripeFill; });
    });
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
  }

  const now = new Date();
  const ds = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}`;
  const filename = `tvstats_${month}_${ds}.xlsx`;
  const filepath = path.join(__dirname, '..', filename);
  await workbook.xlsx.writeFile(filepath);
  return { filepath, filename, days: valid.length };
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
    return {
      proxy: c.proxy || '', proxyType: c.proxyType || 'http',
      deepseekApiKey: c.deepseekApiKey || '', theme: c.theme || 'light',
      fontScale: Number(c.fontScale || 100),
      uiScale: Number(c.uiScale || 100),
      xhsServer: c.xhsServer || XHS_DEFAULT_SERVER,
      xhsToken: c.xhsToken || XHS_DEFAULT_TOKEN,
      xhsProjectPath: c.xhsProjectPath || XHS_DEFAULT_PROJECT,
      xhsMaxTerms: Number(c.xhsMaxTerms || 10),
      xhsMode: c.xhsMode || 'local',
      xhsLocalPort: Number(c.xhsLocalPort || XHS_DEFAULT_PORT),
      xhsKeywords: c.xhsKeywords || '',
      xhsLimit: Number(c.xhsLimit || 30),
      xhsIntervalMinutes: Number(c.xhsIntervalMinutes || 30),
      xhsProfilePath: c.xhsProfilePath || path.join(
        process.env.USERPROFILE || process.env.HOME || '', '.xhsyq_one_click',
      ),
      llmApiKey: c.llmApiKey || '',
      llmBaseUrl: c.llmBaseUrl || '',
      llmModel: c.llmModel || '',
    };
  });

  ipcMain.handle('api:config:save', (_event, data) => {
    const cfg = loadConfig();
    if (data.proxy !== undefined) cfg.proxy = data.proxy;
    if (data.proxyType !== undefined) cfg.proxyType = data.proxyType;
    if (data.deepseekApiKey !== undefined) cfg.deepseekApiKey = data.deepseekApiKey;
    if (data.theme !== undefined) cfg.theme = data.theme;
    if (data.fontScale !== undefined) cfg.fontScale = Number(data.fontScale) || 100;
    if (data.uiScale !== undefined) cfg.uiScale = Number(data.uiScale) || 100;
    if (data.xhsServer !== undefined) cfg.xhsServer = data.xhsServer;
    if (data.xhsToken !== undefined) cfg.xhsToken = data.xhsToken;
    if (data.xhsProjectPath !== undefined) cfg.xhsProjectPath = data.xhsProjectPath;
    if (data.xhsMaxTerms !== undefined) cfg.xhsMaxTerms = data.xhsMaxTerms;
    if (data.xhsMode !== undefined) cfg.xhsMode = data.xhsMode;
    if (data.xhsLocalPort !== undefined) cfg.xhsLocalPort = data.xhsLocalPort;
    if (data.xhsKeywords !== undefined) cfg.xhsKeywords = data.xhsKeywords;
    if (data.xhsLimit !== undefined) cfg.xhsLimit = data.xhsLimit;
    if (data.xhsIntervalMinutes !== undefined) cfg.xhsIntervalMinutes = data.xhsIntervalMinutes;
    if (data.xhsProfilePath !== undefined) cfg.xhsProfilePath = data.xhsProfilePath;
    if (data.llmApiKey !== undefined) cfg.llmApiKey = data.llmApiKey;
    if (data.llmBaseUrl !== undefined) cfg.llmBaseUrl = data.llmBaseUrl;
    if (data.llmModel !== undefined) cfg.llmModel = data.llmModel;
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
  ipcMain.handle('window:set-zoom', (_event, factor) => {
    const f = Math.max(0.7, Math.min(1.5, Number(factor) || 1));
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.setZoomFactor(f);
    return f;
  });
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

  ipcMain.handle('api:tv:fetch', async (event, params) => {
    const { date, proxy, proxyType } = params;
    const cfg = loadConfig(); const pUrl = proxy || cfg.proxy || ''; const pType = proxyType || cfg.proxyType || 'http';
    const sendProgress = (message: string) => {
      try { event.sender.send('fetch:progress', { source: 'tvstats', stage: 'verify', message }); } catch {}
    };
    try {
      let challenge = false;
      let html = '';
      try {
        html = await fetchTVStatsHtml(date, pUrl, pType);
        if (isCloudflareChallenge(html)) challenge = true;
      } catch (err: any) {
        const status = err?.response?.status;
        if (status === 403 || status === 503) challenge = true;
        else if (status === 404) throw new Error('该日期源站暂无数据（数据可能延迟更新），请换一个更早的日期');
        else throw err;
      }
      if (challenge) {
        html = await fetchTVStatsViaBrowser(getTVStatsUrl(date), sendProgress);
        sendProgress('');
      }
      const items = parseTVStatsHtml(html);
      if (challenge && items.length === 0) throw new Error('人机验证后仍未获取到数据，请重试');
      addHistoryRecord({ type: 'fetch', source: '欧美', date, count: items.length, status: 'success' });
      return { success: true, count: items.length, items };
    } catch (err: any) {
      sendProgress('');
      addHistoryRecord({ type: 'fetch', source: '欧美', date, count: 0, status: 'failed', error: err.message });
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('api:tv:export', async (_event, params) => {
    try { const result = await exportTVStatsToExcel(params.items || [], params.date || ''); addHistoryRecord({ type: 'export', source: '欧美', date: params.date, count: (params.items || []).length, status: 'success', filename: result.filename }); return { success: true, ...result }; }
    catch (err: any) { addHistoryRecord({ type: 'export', source: '欧美', status: 'failed', error: err.message }); return { success: false, error: err.message }; }
  });

  ipcMain.handle('api:tv:fetch-month', async (event, params) => {
    const month = params?.month || '';
    const sendProgress = (message: string) => {
      try { event.sender.send('fetch:progress', { source: 'tvstats-month', stage: 'progress', message }); } catch {}
    };
    try {
      if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('月份格式不正确');
      const days = await fetchTVStatsMonth(month, sendProgress);
      sendProgress('');
      const total = days.reduce((a, d) => a + (d.count || 0), 0);
      addHistoryRecord({ type: 'fetch', source: '欧美', date: month, count: total, status: 'success' });
      return { success: true, month, days, total };
    } catch (err: any) {
      sendProgress('');
      addHistoryRecord({ type: 'fetch', source: '欧美', date: month, count: 0, status: 'failed', error: err.message });
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('api:tv:export-month', async (_event, params) => {
    try {
      const days = params?.days || [];
      const result = await exportTVStatsMonthToExcel(params?.month || '', days);
      const total = days.reduce((a: number, d: any) => a + (d.count || 0), 0);
      addHistoryRecord({ type: 'export', source: '欧美', date: params?.month, count: total, status: 'success', filename: result.filename });
      return { success: true, ...result };
    } catch (err: any) {
      addHistoryRecord({ type: 'export', source: '欧美', date: params?.month, status: 'failed', error: err.message });
      return { success: false, error: err.message };
    }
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

  // ========== XHS public-opinion module ==========
  ipcMain.handle('api:xhs:workbench', async (_event, operation: string, payload: any = {}) => {
    const cfg = getXhsConfig();
    const id = String(payload.id || '');
    if (operation === 'collect') {
      try { return { success: true, data: await localCollect(payload) }; }
      catch (err: any) { return { success: false, error: err?.message || String(err) }; }
    }
    if (operation === 'stop') return { success: true, data: { stopped: localStop() } };
    if (operation === 'decide') {
      try { return { success: true, data: localDecide(payload) }; }
      catch (err: any) { return { success: false, error: err?.message || String(err) }; }
    }
    if (operation === 'saveKeywords') {
      localSaveKeywords(payload?.items || []);
      return { success: true, data: { ok: true } };
    }
    const llmCfg = { apiKey: cfg.llmApiKey, baseUrl: cfg.llmBaseUrl, model: cfg.llmModel };
    if (operation === 'comments' && id) {
      try { return { success: true, data: await localSyncComments(id, llmCfg) }; }
      catch (err: any) { return { success: false, error: err?.message || String(err) }; }
    }
    if (operation === 'startAiReview') {
      return { success: true, data: localAiStart((payload?.candidate_ids || []).map(Number), llmCfg) };
    }
    if (operation === 'aiReviewStatus') return { success: true, data: localAiStatus() };
    if (operation === 'aiReviewResults') {
      try { return { success: true, data: localAiResults(id) }; }
      catch (err: any) { return { success: false, error: err?.message || String(err) }; }
    }
    if (LOCAL_READ_OPS.has(operation)) {
      try { return { success: true, data: localWorkbench(operation, payload) }; }
      catch (err: any) { return { success: false, error: err?.message || String(err) }; }
    }
    const runId = String(payload.runId || '');
    const notePath = /^\d+$/.test(id) ? `notes/${id}` : '';
    const runPath = /^[a-zA-Z0-9-]{1,64}$/.test(runId) ? `runs/${runId}` : '';
    const accountPath = /^[a-f0-9]{24}$/.test(id) ? `accounts/${id}` : '';
    const aiResultsPath = id === 'pending' ? 'ai-review/pending-results'
      : /^[a-f0-9]{32}$/.test(id) ? `ai-review/${id}/results` : '';
    const methods: Record<string, [string, string, any?]> = {
      dashboard: ['GET', 'dashboard', { hours: payload.hours }],
      notes: ['GET', 'notes', payload],
      review: ['GET', 'review', payload],
      accounts: ['GET', 'accounts'],
      keywords: ['GET', 'keywords'],
      saveKeywords: ['POST', 'keywords', { items: payload?.items || [] }],
      history: ['GET', '/api/collect/history', payload],
      collect: ['POST', 'collect', {
        ...payload, limit: Math.max(1, Math.min(1000, Math.floor(cfg.limit || 30))),
      }],
      stop: ['POST', '/api/collect/stop'],
      detail: ['GET', notePath],
      comments: ['POST', notePath && `${notePath}/comments`],
      followup: ['PUT', notePath && `${notePath}/followup`, { status: payload.status, comment_id: payload.comment_id }],
      run: ['GET', runPath],
      retry: ['POST', runPath && `${runPath}/retry`],
      addAccount: ['POST', 'accounts', payload],
      editAccount: ['PUT', accountPath, payload],
      importNote: ['POST', 'official-notes', { url: payload.url }],
      decide: ['PUT', runPath && notePath && `/api/collect/${runId}/review/${id}`, {
        verdict: payload.verdict, kind: payload.kind, sentiment: payload.sentiment,
      }],
      startAiReview: ['POST', 'ai-review', { candidate_ids: payload.candidate_ids }],
      aiReviewStatus: ['GET', 'ai-review'],
      aiReviewResults: ['GET', aiResultsPath],
    };
    const request = Object.prototype.hasOwnProperty.call(methods, operation) ? methods[operation] : undefined;
    if (!request?.[1]) return { success: false, error: '操作或参数无效。' };
    try {
      if (cfg.mode === 'local') {
        const service = await ensureXhsService();
        if (!service.ok) return { success: false, error: service.error };
      }
      const [method, endpoint, values] = request;
      const local = cfg.mode === 'local';
      const base = local ? `http://127.0.0.1:${cfg.localPort}` : cfg.server;
      const res = await axios({
        method, url: base + (endpoint.startsWith('/') ? endpoint : '/api/xhs/workbench/' + endpoint),
        headers: local ? undefined : { 'X-Import-Token': cfg.token },
        params: method === 'GET' ? values : undefined,
        data: method !== 'GET' ? values : undefined,
        timeout: 30000,
      });
      return { success: true, data: res.data };
    } catch (error: any) {
      const detail = error?.response?.data?.detail;
      return { success: false, error: typeof detail === 'string' ? detail : detail?.message || error.message };
    }
  });
  ipcMain.handle('api:xhs:data', async (_event, params) => {
    const cfg = getXhsConfig();
    const hours = Number(params?.hours || 48);
    try {
      if (cfg.mode === 'local') {
        const svc = await ensureXhsService();
        if (!svc.ok) return { success: false, error: svc.error, mode: 'local' };
        const port = cfg.localPort;
        const [overview, posts, alerts, trend] = await Promise.all([
          xhsLocalGet(port, '/api/overview'),
          xhsLocalGet(port, '/api/posts?limit=200'),
          xhsLocalGet(port, '/api/alerts?limit=50'),
          xhsLocalGet(port, `/api/trend?hours=${hours}`),
        ]);
        return { success: true, mode: 'local', overview, posts, alerts, trend };
      }
      const { server, token } = cfg;
      const [overview, posts, alerts, trend] = await Promise.all([
        xhsGet(server, token, '/api/overview'),
        xhsGet(server, token, '/api/posts?limit=200'),
        xhsGet(server, token, '/api/alerts?limit=50'),
        xhsGet(server, token, `/api/trend?hours=${hours}`),
      ]);
      return { success: true, mode: 'server', overview, posts, alerts, trend };
    } catch (err: any) {
      addErrorLog('xhs:data', err.message, err.stack);
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('api:xhs:collect', async (event, params) => {
    if (xhsProcess) return { success: false, error: '采集正在进行，请稍后' };
    const cfg = getXhsConfig();
    const { server, token, project, maxTerms } = cfg;
    if (cfg.mode === 'local') {
      const emit = (line: string) => { try { event.sender.send('xhs:log', line); } catch {} };
      try {
        const svc = await ensureXhsService();
        if (!svc.ok) return { success: false, error: svc.error };
        const keywords = String(cfg.keywords || '')
          .split(/[,，\s、]+/).map((w) => w.trim()).filter(Boolean);
        const backfill = params?.incremental === false || !!params?.period || !!params?.start_date;
        const body: any = { sort: params?.sort || 'time_descending' };
        if (backfill) {
          body.incremental = false;
          body.period = params?.start_date && params?.end_date ? 'dates' : (params?.period || '24h');
          if (params?.start_date && params?.end_date) {
            body.start_date = params.start_date;
            body.end_date = params.end_date;
          }
          if (params?.note_type) body.note_type = params.note_type;
          if (params?.publish_time) body.publish_time = params.publish_time;
          emit('已提交补采集任务（历史范围 + 深度滚动）…\n');
        } else {
          body.incremental = true;
          emit('已提交 Web 版增量采集任务（候选池 → AI 标注 → 原文核对）…\n');
        }
        if (keywords.length) body.keywords = keywords;
        const res = await axios.post(`http://127.0.0.1:${cfg.localPort}/api/collect/start`, body, { timeout: 30000 });
        return { success: true, accepted: true, data: res.data };
      } catch (err: any) {
        const detail = err?.response?.data?.detail || err.message;
        emit(`采集任务提交失败：${detail}\n`);
        addHistoryRecord({ type: 'fetch', source: '小红书舆情', count: 0, status: 'failed', error: detail });
        return { success: false, error: detail };
      }
    }
    const script = path.join(project, 'scripts', 'local_collector.py');
    if (!fs.existsSync(script)) {
      return { success: false, error: `找不到采集脚本：${script}` };
    }
    const python = process.platform === 'win32' ? 'python' : 'python3';
    const sender = event.sender;
    const emit = (line: string) => { try { sender.send('xhs:log', line); } catch {} };
    const child = spawn(python, [
      '-u', script,
      '--server', server,
      '--token', token,
      '--max-terms', String(params?.maxTerms || maxTerms),
    ], { cwd: project, windowsHide: true });
    xhsProcess = child;
    child.stdout.on('data', (d: any) => emit(d.toString('utf8')));
    child.stderr.on('data', (d: any) => emit(d.toString('utf8')));
    return await new Promise((resolve) => {
      child.on('error', (err: any) => {
        xhsProcess = null;
        addErrorLog('xhs:collect', err.message, err.stack);
        resolve({ success: false, error: err.message });
      });
      child.on('close', (code: number) => {
        xhsProcess = null;
        addHistoryRecord({ type: 'fetch', source: '小红书舆情', count: 0, status: code === 0 ? 'success' : 'failed' });
        resolve({ success: code === 0, code });
      });
    });
  });

  ipcMain.handle('api:xhs:stop', async () => {
    const cfg = getXhsConfig();
    let stopped = false;
    try {
      if (cfg.mode === 'local') {
        await ensureXhsService();
        const res = await axios.post(
          `http://127.0.0.1:${cfg.localPort}/api/xhs/workbench/stop`, {}, { timeout: 5000 },
        );
        stopped = !!res.data?.stopped;
      } else {
        const res = await axios.post(cfg.server + '/api/collect/stop', {}, {
          headers: { 'X-Import-Token': cfg.token }, timeout: 5000,
        });
        stopped = !!res.data?.stopped;
      }
    } catch {}
    // 兼容旧的独立 python 采集进程
    if (xhsProcess) {
      try { xhsProcess.kill(); } catch {}
      xhsProcess = null;
      stopped = true;
    }
    return { success: stopped, stopped };
  });

  ipcMain.handle('api:xhs:config', () => getXhsConfig());

  ipcMain.handle('api:xhs:create-group', async (_event, payload) => {
    const cfg = getXhsConfig();
    try {
      if (cfg.mode === 'local') {
        const svc = await ensureXhsService();
        if (!svc.ok) return { success: false, error: svc.error };
        const res = await axios.post(`http://127.0.0.1:${cfg.localPort}/api/groups`, payload, { timeout: 30000 });
        return { success: true, data: res.data };
      }
      const res = await axios.post(cfg.server + '/api/groups', payload, {
        headers: { 'X-Import-Token': cfg.token }, timeout: 30000,
      });
      return { success: true, data: res.data };
    } catch (err: any) {
      return { success: false, error: err?.response?.data?.detail || err.message };
    }
  });

  ipcMain.handle('api:xhs:delete-group', async (_event, groupId) => {
    const cfg = getXhsConfig();
    try {
      if (cfg.mode === 'local') {
        await axios.delete(`http://127.0.0.1:${cfg.localPort}/api/groups/${groupId}`, { timeout: 30000 });
      } else {
        await axios.delete(cfg.server + `/api/groups/${groupId}`, {
          headers: { 'X-Import-Token': cfg.token }, timeout: 30000,
        });
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.response?.data?.detail || err.message };
    }
  });

  ipcMain.handle('api:xhs:ai-analyze', async () => {
    const cfg = getXhsConfig();
    try {
      const svc = await ensureXhsService();
      if (!svc.ok) return { success: false, error: svc.error };
      const data = await xhsLocalGet(cfg.localPort, '/api/briefing?hours=24&refresh=true');
      if (!data?.text) return { success: false, error: '简报生成失败' };
      return { success: true, text: data.text, source: data.source };
    } catch (err: any) {
      addErrorLog('xhs:ai', err.message, err.stack);
      return { success: false, error: err?.response?.data?.detail || err.message };
    }
  });

  ipcMain.handle('api:xhs:set-schedule', async (_event, params) => {
    const cfg = getXhsConfig();
    const interval = Math.max(5, Math.min(120, Number(params?.interval) || 30));
    try {
      if (cfg.mode !== 'local') return { success: false, error: '仅本机模式支持定时设置' };
      const svc = await ensureXhsService();
      if (!svc.ok) return { success: false, error: svc.error };
      const res = await axios.put(
        `http://127.0.0.1:${cfg.localPort}/api/collect/schedule`,
        { daily_enabled: false, daily_time: '09:00', realtime_enabled: true, realtime_interval: interval },
        { timeout: 20000 },
      );
      return { success: true, data: res.data };
    } catch (err: any) {
      return { success: false, error: err?.response?.data?.detail || err.message };
    }
  });

  ipcMain.handle('api:xhs:login-status', async () => {
    const cfg = getXhsConfig();
    try {
      const svc = await ensureXhsService();
      if (!svc.ok) return { success: false, error: svc.error };
      const data = await xhsLocalGet(cfg.localPort, '/api/xhs/status?force=true');
      return { success: true, ...data };
    } catch (err: any) {
      return { success: false, error: err?.response?.data?.detail || err.message };
    }
  });

  ipcMain.handle('api:xhs:open-debug-browser', async () => {
    const cfg = getXhsConfig();
    const browser = findSystemBrowser();
    if (!browser) return { success: false, error: '找不到可用的 Chrome / Edge 浏览器。' };
    try {
      fs.mkdirSync(cfg.profilePath, { recursive: true });
      const child = spawn(browser.path, [
        '--remote-debugging-port=9222',
        `--user-data-dir=${cfg.profilePath}`,
        '--no-first-run', '--no-default-browser-check',
        'https://www.xiaohongshu.com',
      ], { detached: true, stdio: 'ignore', windowsHide: false });
      child.unref();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('api:xhs:login', async () => ({
    success: true,
    message: '请在打开的采集浏览器中扫码登录小红书。',
  }));

  ipcMain.handle('api:xhs:dashboard', async (_event, params) => {
    const cfg = getXhsConfig();
    const hours = Number(params?.hours || 48);
    try {
      if (cfg.mode === 'local') {
        const svc = await ensureXhsService();
        if (!svc.ok) return { success: false, error: svc.error };
        return { success: true, data: await xhsLocalGet(cfg.localPort, `/api/xhs/dashboard?hours=${hours}`) };
      }
      return { success: true, data: await xhsGet(cfg.server, cfg.token, `/api/xhs/dashboard?hours=${hours}`) };
    } catch (err: any) {
      return { success: false, error: err?.response?.data?.detail || err.message };
    }
  });

  ipcMain.handle('api:xhs:notes', async (_event, params) => {
    const cfg = getXhsConfig();
    const search = new URLSearchParams({ limit: String(params?.limit || 300) });
    if (params?.project) search.set('project', params.project);
    if (params?.sentiment) search.set('sentiment', params.sentiment);
    if (params?.hours) search.set('hours', String(params.hours));
    try {
      if (cfg.mode === 'local') {
        const svc = await ensureXhsService();
        if (!svc.ok) return { success: false, error: svc.error };
        return { success: true, items: await xhsLocalGet(cfg.localPort, `/api/xhs/notes?${search}`) };
      }
      return { success: true, items: await xhsGet(cfg.server, cfg.token, `/api/xhs/notes?${search}`) };
    } catch (err: any) {
      return { success: false, error: err?.response?.data?.detail || err.message };
    }
  });

  ipcMain.handle('api:xhs:run-candidates', async (_event, params) => {
    const cfg = getXhsConfig();
    const runId = params?.runId;
    if (!runId) return { success: false, error: '缺少采集任务 ID' };
    try {
      if (cfg.mode === 'local') {
        const svc = await ensureXhsService();
        if (!svc.ok) return { success: false, error: svc.error };
        return { success: true, items: await xhsLocalGet(cfg.localPort, `/api/xhs/run-candidates?run_id=${encodeURIComponent(runId)}`) };
      }
      return { success: true, items: await xhsGet(cfg.server, cfg.token, `/api/xhs/run-candidates?run_id=${encodeURIComponent(runId)}`) };
    } catch (err: any) {
      return { success: false, error: err?.response?.data?.detail || err.message };
    }
  });

  ipcMain.handle('api:xhs:briefing', async (_event, params) => {
    const cfg = getXhsConfig();
    const group = params?.project ? `&group=${encodeURIComponent(params.project)}` : '';
    const refresh = params?.refresh ? 'true' : 'false';
    try {
      if (cfg.mode === 'local') {
        const svc = await ensureXhsService();
        if (!svc.ok) return { success: false, error: svc.error };
        return { success: true, data: await xhsLocalGet(cfg.localPort, `/api/briefing?hours=24&refresh=${refresh}${group}`) };
      }
      return { success: true, data: await xhsGet(cfg.server, cfg.token, `/api/briefing?hours=24&refresh=${refresh}${group}`) };
    } catch (err: any) {
      return { success: false, error: err?.response?.data?.detail || err.message };
    }
  });

  ipcMain.handle('api:xhs:history', async (_event, params) => {
    const cfg = getXhsConfig();
    const search = new URLSearchParams({ limit: String(params?.limit || 50) });
    if (params?.before) search.set('before', params.before);
    if (params?.offset) search.set('offset', String(params.offset));
    try {
      if (cfg.mode === 'local') {
        const svc = await ensureXhsService();
        if (!svc.ok) return { success: false, error: svc.error };
        return { success: true, data: await xhsLocalGet(cfg.localPort, `/api/collect/history?${search}`) };
      }
      return { success: true, data: await xhsGet(cfg.server, cfg.token, `/api/collect/history?${search}`) };
    } catch (err: any) {
      return { success: false, error: err?.response?.data?.detail || err.message };
    }
  });

  ipcMain.handle('api:xhs:progress', async () => {
    const cfg = getXhsConfig();
    try {
      if (cfg.mode === 'local') {
        const svc = await ensureXhsService();
        if (!svc.ok) return { success: false, error: svc.error };
        const [status, history] = await Promise.all([
          xhsLocalGet(cfg.localPort, '/api/collect/status'),
          xhsLocalGet(cfg.localPort, '/api/collect/history?limit=10'),
        ]);
        return { success: true, status, history };
      }
      const [status, history] = await Promise.all([
        xhsGet(cfg.server, cfg.token, '/api/collect/status'),
        xhsGet(cfg.server, cfg.token, '/api/collect/history?limit=10'),
      ]);
      return { success: true, status, history };
    } catch (err: any) {
      return { success: false, error: err?.response?.data?.detail || err.message };
    }
  });

  ipcMain.handle('api:xhs:review', async (_event, params) => {
    const cfg = getXhsConfig();
    const runId = params?.runId;
    if (!runId) return { success: false, error: '缺少采集任务 ID' };
    try {
      if (cfg.mode !== 'local') return { success: false, error: '仅本机模式支持候选复核' };
      const svc = await ensureXhsService();
      if (!svc.ok) return { success: false, error: svc.error };
      const items = await xhsLocalGet(cfg.localPort, `/api/collect/${runId}/review`);
      return { success: true, items };
    } catch (err: any) {
      return { success: false, error: err?.response?.data?.detail || err.message };
    }
  });

  ipcMain.handle('api:xhs:review-decide', async (_event, params) => {
    const cfg = getXhsConfig();
    try {
      if (cfg.mode !== 'local') return { success: false, error: '仅本机模式支持候选复核' };
      const res = await axios.put(
        `http://127.0.0.1:${cfg.localPort}/api/collect/${params.runId}/review/${params.id}`,
        { verdict: params.verdict, kind: params.kind || 'candidate' },
        { timeout: 30000 },
      );
      return { success: true, data: res.data };
    } catch (err: any) {
      return { success: false, error: err?.response?.data?.detail || err.message };
    }
  });

  ipcMain.handle('api:xhs:restart-service', async () => {
    const current = xhsServiceProcess;
    if (current && current.exitCode === null) {
      const exited = await new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => { current.removeListener('exit', onExit); resolve(false); }, 5000);
        function onExit() { clearTimeout(timer); resolve(true); }
        current.once('exit', onExit);
        if (!current.kill()) { clearTimeout(timer); current.removeListener('exit', onExit); resolve(false); }
      });
      if (!exited) return { ok: false, error: '本机采集服务未能退出，请重试。' };
    }
    xhsServiceProcess = null;
    xhsServicePromise = null;
    xhsServiceLogs = [];
    return await ensureXhsService();
  });

  ipcMain.handle('api:xhs:service-log', () => xhsServiceLogs.join(''));

  ipcMain.handle('api:xhs:open-note', async (_event, url) => {
    try {
      if (!url) return { success: false, error: '链接为空' };
      const cfg = getXhsConfig();
      const browser = findSystemBrowser();
      if (!browser) {
        await shell.openExternal(url);
        return { success: true, fallback: true };
      }
      try { fs.mkdirSync(cfg.profilePath, { recursive: true }); } catch {}
      const child = spawn(browser.path, [
        `--user-data-dir=${cfg.profilePath}`,
        '--no-first-run',
        '--no-default-browser-check',
        url,
      ], { detached: true, stdio: 'ignore', windowsHide: false });
      child.unref();
      return { success: true, browser: browser.path, profile: cfg.profilePath };
    } catch (e: any) {
      try { await shell.openExternal(url); } catch {}
      return { success: false, error: e.message };
    }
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

  try {
    const savedZoom = Number(loadConfig().uiScale || 100) / 100;
    if (savedZoom && savedZoom !== 1) mainWindow.webContents.setZoomFactor(Math.max(0.7, Math.min(1.5, savedZoom)));
  } catch {}

  mainWindow.on('maximize', () => { mainWindow.webContents.send('window:maximizeChange', true); });
  mainWindow.on('unmaximize', () => { mainWindow.webContents.send('window:maximizeChange', false); });

  if (VITE_DEV_SERVER_URL) { mainWindow.loadURL(VITE_DEV_SERVER_URL); }
  else { mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html')); }

  mainWindow.webContents.setWindowOpenHandler(({ url }: { url: string }) => { shell.openExternal(url); return { action: 'deny' }; });
  mainWindow.on('closed', () => {
    mainWindow = null;
    try { if (xhsServiceProcess && xhsServiceProcess.exitCode === null) xhsServiceProcess.kill(); } catch {}
    app.quit();
    process.exit(0);
  });
}

// 退出时关闭用于人机验证的浏览器实例
app.on('will-quit', () => {
  try { if (tvstatsBrowser?.child && tvstatsBrowser.child.exitCode === null) tvstatsBrowser.child.kill(); } catch {}
  try { if (xhsServiceProcess && xhsServiceProcess.exitCode === null) xhsServiceProcess.kill(); } catch {}
});

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) { app.quit(); } else {
  if (process.env.BEE_DEV_MANAGED === '1' && process.send) {
    process.on('message', (message: unknown) => {
      if (message && typeof message === 'object' && 'type' in message && message.type === 'restart-development-window') {
        app.quit();
      }
    });
  }
  app.on('second-instance', () => { if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); } });
  app.whenReady().then(async () => {
    try { await initXhsStore(); } catch (error) { console.error('[xhs] 本地数据库初始化失败', error); }
    setupIPC(); createWindow(); updater.setupAutoUpdater(mainWindow);
  });
  app.on('window-all-closed', () => {
    try { if (xhsServiceProcess && xhsServiceProcess.exitCode === null) xhsServiceProcess.kill(); } catch {}
    app.quit();
    process.exit(0);
  });
}

export {};
