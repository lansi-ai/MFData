# Fundex 数据抓取功能实现计划

## 概要

为"蜜蜂数据"新增 `https://www.fundex.co.kr/fxmain.do` 数据源，抓取 K-Content（韩剧/韩综）网络话题度排行。该网站为单页结构，返回最新 Top 10 数据，无需分页或日期参数。

## 当前状态分析

**FUNdex 网站数据结构：**
- 排名 1-10
- 韩文标题 + 英文标题
- 类型（Drama/Show）
- 首播/上线日期
- 播出平台（Netflix / SBS / JTBC / tvN 等）
- 话题度百分比（BuzzWorthiness %）

**现有模式参考：** TV Stats（`tvstats.js` + `main.js` TV 相关函数）— 单页抓取 + cheerio 解析 + ExcelJS 导出。

## 涉及文件

### 1. `main.js` — 后端抓取/解析/导出/IPC

**新增三个函数**（在 TV Stats 函数组之后，约第 325 行）：

```javascript
// ========== Fundex 抓取 ==========
async function fetchFundexHtml(proxyUrl, proxyType) {
  const url = 'https://www.fundex.co.kr/fxmain.do';
  const agent = getProxyAgent(proxyUrl, proxyType);
  const opts = {
    timeout: 30000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
      'Accept-Language': 'ko-KR,ko;q=0.9',
    },
  };
  if (agent) { opts.httpsAgent = agent; opts.proxy = false; }
  const res = await axios.get(url, opts);
  return res.data;
}

function parseFundexHtml(html) {
  const items = [];
  try {
    const $ = cheerio.load(html);
    // 通过 cheerio 选择器提取排行数据
    // 需要根据实际 HTML 结构调整选择器
    // 预估结构：每个 item 卡片包含 rank, title, engTitle, type, date, network, buzzWorthiness
  } catch (e) { /* parse error */ }
  return items;
}

async function exportFundexToExcel(items) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('数据');
  sheet.columns = [
    { header: '排名', key: 'rank', width: 6 },
    { header: '名称', key: 'title', width: 30 },
    { header: '英文名', key: 'engTitle', width: 30 },
    { header: '类型', key: 'type', width: 10 },
    { header: '日期', key: 'date', width: 12 },
    { header: '平台', key: 'network', width: 16 },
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
  const filename = `fundex_${ds}.xlsx`;
  const filepath = path.join(__dirname, filename);
  await workbook.xlsx.writeFile(filepath);
  return { filepath, filename };
}
```

**新增两个 IPC handler**（在 `setupIPC()` 内，TV Stats handler 之后）：

```javascript
ipcMain.handle('api:fundex:fetch', async (event, params) => {
  const { proxy, proxyType } = params;
  const cfg = loadConfig();
  const pUrl = proxy || cfg.proxy || '';
  const pType = proxyType || cfg.proxyType || 'http';
  try {
    const html = await fetchFundexHtml(pUrl, pType);
    const items = parseFundexHtml(html);
    addHistoryRecord({ type: 'fetch', source: 'Fundex', count: items.length, status: 'success' });
    return { success: true, count: items.length, items };
  } catch (err) {
    addHistoryRecord({ type: 'fetch', source: 'Fundex', count: 0, status: 'failed', error: err.message });
    return { success: false, error: err.message };
  }
});

ipcMain.handle('api:fundex:export', async (event, params) => {
  try {
    const result = await exportFundexToExcel(params.items || []);
    addHistoryRecord({ type: 'export', source: 'Fundex', count: (params.items || []).length, status: 'success', filename: result.filename });
    return { success: true, ...result };
  } catch (err) {
    addHistoryRecord({ type: 'export', source: 'Fundex', status: 'failed', error: err.message });
    return { success: false, error: err.message };
  }
});
```

### 2. `preload.js` — 暴露 API 给渲染进程

在第 7 行 `tvExport` 之后添加：

```javascript
fundexFetch: (params) => ipcRenderer.invoke('api:fundex:fetch', params),
fundexExport: (params) => ipcRenderer.invoke('api:fundex:export', params),
```

### 3. `renderer/index.html` — UI 结构

**A. 侧边导航**（`page-tvstats` 导航项之后，约第 27 行）：
```html
<div class="nav-item" data-page="page-fundex">
  <span class="icon">🇰🇷</span>Fundex 排行
</div>
```

**B. 页面内容**（`page-tvstats` 闭合之后，约第 141 行）：
```html
<!-- ========== Fundex ========== -->
<div class="page" id="page-fundex">
  <div class="card">
    <div class="card-title"><span class="icon">⚙</span> 抓取设置</div>
    <div class="hint" style="margin-top:8px;">💡 Fundex 每日统计 K-Content（韩剧/韩综）网络话题度排行 Top 10。</div>
    <div class="form-row" style="margin-top:14px;">
      <button class="btn btn-primary" id="btnFundexFetch" onclick="startFundexFetch()">抓取数据</button>
      <button class="btn btn-outline btn-sm" onclick="clearFundexAll()">清除数据</button>
    </div>
    <div id="fundexStatusBar" class="status-bar"></div>
  </div>
  <div class="card" id="fundexDataCard" style="display:none;">
    <div class="card-title"><span class="icon">📋</span> 抓取结果</div>
    <div class="data-summary" id="fundexDataSummary"></div>
    <div style="display:flex; gap:10px; margin-bottom:14px;">
      <button class="btn btn-success" id="btnFundexExport" onclick="exportFundexData()">导出 Excel</button>
    </div>
    <div class="table-wrapper">
      <table>
        <thead><tr>
          <th style="width:60px;">排名</th>
          <th>名称</th>
          <th>英文名</th>
          <th style="width:70px;">类型</th>
          <th style="width:90px;">日期</th>
          <th style="width:110px;">平台</th>
          <th style="width:70px;">话题度</th>
        </tr></thead>
        <tbody id="fundexTableBody"></tbody>
      </table>
    </div>
  </div>
  <div class="card" id="fundexEmptyCard">
    <div class="empty-state"><div class="icon">🇰🇷</div><p>点击「抓取数据」获取 Fundex K-Content 话题度排行</p></div>
  </div>
</div>
```

**C. 引入 JS**（`history.js` 之后，约第 218 行）：
```html
<script src="fundex.js"></script>
```

### 4. `renderer/fundex.js` — **新建**渲染逻辑

参考 `tvstats.js` 结构，实现以下函数：
- `startFundexFetch()` — 调用 `window.electronAPI.fundexFetch()`，处理成功/失败
- `renderFundexTable(items)` — 渲染摘要和表格
- `renderFundexItemRow(item)` — 生成单行 HTML
- `exportFundexData()` — 调用 `window.electronAPI.fundexExport()`
- `clearFundexAll()` — 清空数据和 UI

数据字段（与后端 Excel 列一致）：
```
{ rank, title, engTitle, type, date, network, buzzWorthiness }
```

### 5. `renderer/dashboard.js` — 仪表盘卡片

在 `sources-grid` 的 TV Stats 卡片之后（约第 46-55 行 `</div>` 之前）添加：

```javascript
,<div class="source-card" onclick="navigateTo('page-fundex')">
  <div class="source-header">
    <div class="source-icon" style="background:#fff7ed;color:#f97316;">🇰🇷</div>
    <div class="source-name">Fundex 排行</div>
  </div>
  <div class="source-desc">抓取 fundex.co.kr K-Content 网络话题度排名，每日更新 Top 10。</div>
  <div class="source-meta">
    <span>🌐 fundex.co.kr</span><span>🇰🇷 K-Content</span><span>📋 Excel 导出</span>
  </div>
</div>`;
```

### 6. `renderer/settings.js` — 代理测试站点

在 `testProxy()` 函数的 sites/labels（第 77-78 行）追加：

```javascript
// sites 数组增加 'fundex.co.kr'
// labels 增加 'fundex.co.kr': 'Fundex'
```

### 7. `renderer/app.js` — 仪表盘统计

`loadDashboard()` 中统计卡片需包含 Fundex 类型的 fetch 记录。在已有的统计逻辑中追加对 `source === 'Fundex'` 的处理。

---

## 关键决策

1. **无日期参数**：Fundex 只显示最新排行，不设日期选择器，简化 UI。
2. **无分页**：Top 10 数据量小，不需要前端分页（与 TV Stats 不同）。
3. **解析策略**：使用 cheerio 选择器从 HTML 提取数据；若网站为 JS 动态渲染，回退方案是在 `fetchFundexHtml` 中查找嵌入式 JSON 数据（类似 TV Stats 的 `__NEXT_DATA__` 模式）。
4. **代理支持**：复用现有 `getProxyAgent()` 机制，自动跟随全局代理设置。

## 验证步骤

1. 启动应用 → 仪表盘出现 Fundex 卡片
2. 侧边栏/仪表盘点击进入 Fundex 页面
3. 点击「抓取数据」→ 状态栏显示进度 → 表格渲染 10 条数据
4. 点击「导出 Excel」→ 生成 .xlsx 文件并打开
5. 抓取记录页面出现 Fundex 记录
6. 代理设置 → 测试连接 → 直连/代理通道均包含 fundex.co.kr
