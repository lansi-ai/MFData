var dsData = [];

async function loadDsApiKey() {
  try {
    const cfg = await window.electronAPI.getConfig();
    const key = cfg.deepseekApiKey || '';
    const input = document.getElementById('dsApiKey');
    if (input) { input.value = key; input.disabled = !!key; }
    const editBtn = document.getElementById('btnEditDsKey');
    const saveBtn = document.getElementById('btnSaveDsKey');
    if (key) {
      if (editBtn) editBtn.style.display = 'inline-flex';
      if (saveBtn) saveBtn.style.display = 'none';
    } else {
      if (editBtn) editBtn.style.display = 'none';
      if (saveBtn) saveBtn.style.display = 'inline-flex';
      if (input) input.disabled = false;
    }
  } catch (e) { /* ignore */ }
}

function enableDsApiKeyEdit() {
  const input = document.getElementById('dsApiKey');
  const editBtn = document.getElementById('btnEditDsKey');
  const saveBtn = document.getElementById('btnSaveDsKey');
  if (input) input.disabled = false;
  if (editBtn) editBtn.style.display = 'none';
  if (saveBtn) saveBtn.style.display = 'inline-flex';
}

async function saveDsApiKey() {
  const input = document.getElementById('dsApiKey');
  const key = (input.value || '').trim();
  if (!key) { alert('请输入 API Key'); return; }
  try {
    const cfg = await window.electronAPI.getConfig();
    cfg.deepseekApiKey = key;
    await window.electronAPI.saveConfig({ proxy: cfg.proxy || '', proxyType: cfg.proxyType || 'http', deepseekApiKey: key });
    input.disabled = true;
    document.getElementById('btnEditDsKey').style.display = 'inline-flex';
    document.getElementById('btnSaveDsKey').style.display = 'none';
  } catch (e) {
    alert('保存失败: ' + e.message);
  }
}

async function startDatasourceRecommend() {
  const input = document.getElementById('dsApiKey');
  const key = (input.value || '').trim();
  if (!key) { alert('请先配置 DeepSeek API Key'); return; }

  const btn = document.getElementById('btnDsRecommend');
  const bar = document.getElementById('dsStatusBar');
  btn.loading = true; btn.disabled = true;
  bar.style.display = 'block'; bar.className = 'status-bar'; bar.textContent = '正在调用 DeepSeek AI 获取推荐...（约 10-30 秒）';

  try {
    const res = await window.electronAPI.datasourceFetch({ apiKey: key });
    if (!res.success) {
      bar.className = 'status-bar error'; bar.textContent = '推荐失败: ' + (res.error || '未知错误');
      btn.loading = false; btn.disabled = false;
      return;
    }
    dsData = res.items || [];

    document.getElementById('dsEmptyCard').style.display = 'none';
    document.getElementById('dsDataCard').style.display = 'block';
    document.getElementById('btnDsExport').disabled = false;
    bar.className = 'status-bar success'; bar.textContent = '推荐完成！共 ' + dsData.length + ' 个推荐网站';
    renderDsResults(res.raw);
  } catch (err) {
    bar.className = 'status-bar error'; bar.textContent = '请求失败: ' + (err.message || err);
  }
  btn.loading = false; btn.disabled = false;
}

function renderDsResults(raw) {
  const el = document.getElementById('dsResults');
  const summary = document.getElementById('dsDataSummary');
  if (!raw || !raw.categories) { el.innerHTML = '<p>无数据</p>'; return; }

  const cats = raw.categories || [];
  let totalSites = 0;
  let summaryParts = [];
  for (const cat of cats) {
    const subs = cat.subcategories || [];
    let count = 0;
    for (const sub of subs) count += (sub.sites || []).length;
    totalSites += count;
    summaryParts.push(cat.name + ' ' + count + '个');
  }
  summary.textContent = '共 ' + totalSites + ' 个推荐网站 | ' + summaryParts.join(' · ');

  const areaIcons = { '亚太': '🌏', '欧美': '🌍', '非洲': '🌍', '中东': '🌍' };
  const regionIcons = {
    '中国大陆': '🇨🇳', '台湾': '🇹🇼', '香港': '🇭🇰', '日本': '🇯🇵', '韩国': '🇰🇷',
    '印度': '🇮🇳', '泰国': '🇹🇭', '越南': '🇻🇳', '印尼': '🇮🇩', '马来西亚': '🇲🇾',
    '菲律宾': '🇵🇭', '新加坡': '🇸🇬',
    '美国': '🇺🇸', '英国': '🇬🇧', '法国': '🇫🇷', '德国': '🇩🇪', '意大利': '🇮🇹',
    '西班牙': '🇪🇸', '加拿大': '🇨🇦', '澳大利亚': '🇦🇺', '俄罗斯': '🇷🇺', '巴西': '🇧🇷', '墨西哥': '🇲🇽',
    '尼日利亚': '🇳🇬', '南非': '🇿🇦', '肯尼亚': '🇰🇪', '埃及': '🇪🇬',
    '阿联酋': '🇦🇪', '沙特': '🇸🇦', '土耳其': '🇹🇷', '以色列': '🇮🇱',
  };

  let html = '';
  for (const cat of cats) {
    const icon = areaIcons[cat.name] || '🌐';
    html += `<div class="ds-area"><div class="ds-area-title">${icon} ${cat.name}</div>`;
    for (const sub of (cat.subcategories || [])) {
      const flag = regionIcons[sub.name] || '';
      html += `<div class="ds-sub"><div class="ds-sub-title">${flag} ${sub.name}</div><div class="ds-sites">`;
      for (const site of (sub.sites || [])) {
        html += `<div class="ds-site-card">
          <div class="ds-site-name">${escHtml(site.name)}</div>
          <div class="ds-site-url"><a href="#" onclick="openDsSite('${escAttr(site.url)}')">${escHtml(site.url)}</a></div>
          ${site.description ? '<div class="ds-site-desc">' + escHtml(site.description) + '</div>' : ''}
        </div>`;
      }
      html += '</div></div>';
    }
    html += '</div>';
  }
  el.innerHTML = html;
}

function openDsSite(url) {
  if (window.electronAPI && window.electronAPI.openExternal) {
    window.electronAPI.openExternal(url);
  }
  return false;
}

function escHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function escAttr(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

async function exportDatasourceData() {
  if (dsData.length === 0) return;
  const btn = document.getElementById('btnDsExport');
  btn.loading = true; btn.disabled = true;
  try {
    const res = await window.electronAPI.datasourceExport({ items: dsData });
    if (res.success) {
      await window.electronAPI.openFile(res.filepath);
    } else {
      alert('导出失败: ' + (res.error || ''));
    }
  } catch (err) { alert('导出出错: ' + err.message); }
  btn.loading = false; btn.disabled = false;
}

function clearDatasourceAll() {
  dsData = [];
  document.getElementById('dsDataCard').style.display = 'none';
  document.getElementById('dsEmptyCard').style.display = 'block';
  document.getElementById('btnDsExport').disabled = true;
  document.getElementById('dsResults').innerHTML = '';
  document.getElementById('dsStatusBar').style.display = 'none';
}
