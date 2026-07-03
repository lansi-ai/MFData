var settingsEditing = false;

function setProxyFormLocked(locked) {
  settingsEditing = !locked;
  document.getElementById('settingsProxyUrl').disabled = locked;
  document.getElementById('settingsProxyType').disabled = locked;
  document.getElementById('btnSaveProxy').style.display = locked ? 'none' : '';
  document.getElementById('btnEditProxy').style.display = locked ? '' : 'none';
}

function refreshSettingsPage() {
  document.getElementById('settingsProxyUrl').value = globalProxy.url;
  document.getElementById('settingsProxyType').value = globalProxy.type;
  document.getElementById('testResult').textContent = '';
  updateProxyStatusBadge();
  setProxyFormLocked(!!globalProxy.url);
}

function updateProxyStatusBadge() {
  var dot = document.getElementById('proxyDot');
  var txt = document.getElementById('proxyStatusText');
  if (globalProxy.url) {
    dot.className = 'proxy-dot on';
    txt.textContent = '已配置 — ' + globalProxy.url;
  } else {
    dot.className = 'proxy-dot';
    txt.textContent = '未配置代理';
  }
}

function enableProxyEdit() {
  setProxyFormLocked(false);
}

async function saveAndApplyProxy() {
  var url = document.getElementById('settingsProxyUrl').value.trim();
  var type = document.getElementById('settingsProxyType').value;
  try {
    await saveProxyConfig(url, type);
    var el = document.getElementById('testResult');
    el.className = 'test-result ok';
    el.textContent = '已保存';
    setTimeout(function() { el.textContent = ''; }, 2000);
    updateProxyStatusBadge();
    setProxyFormLocked(true);
  } catch (e) {
    var el = document.getElementById('testResult');
    el.className = 'test-result fail';
    el.textContent = '保存失败';
  }
}

async function testProxy() {
  var url = document.getElementById('settingsProxyUrl').value.trim();
  var type = document.getElementById('settingsProxyType').value;
  var el = document.getElementById('testResult');
  var log = document.getElementById('connectionLog');

  el.className = 'test-result testing';
  el.textContent = '正在测试直连 + 代理通道...';

  try {
    var data = await window.electronAPI.testProxy({ proxy: url, proxyType: type });
    renderTestResults(data, url);
    el.className = 'test-result ok';
    el.textContent = '测试完成';
    setTimeout(function() { el.textContent = ''; }, 3000);
  } catch (e) {
    el.className = 'test-result fail';
    el.textContent = 'Error: ' + e.message;
  }
}

function formatResult(r) {
  if (!r) return '<td style="color:var(--text-muted);">-</td>';
  if (r.success) return '<td style="color:var(--success);">' + r.statusCode + ' <span style="font-size:11px;">' + r.elapsed + 'ms</span></td>';
  var hint = r.code === 'ETIMEDOUT' ? '超时' : (r.code === 'ECONNREFUSED' ? '拒绝' : '失败');
  return '<td style="color:var(--error);">' + hint + '</td>';
}

function renderTestResults(data, proxyUrl) {
  var log = document.getElementById('connectionLog');
  var now = new Date();
  var ts = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0') + ':' + String(now.getSeconds()).padStart(2, '0');
  var hasProxy = !!proxyUrl;

  var sites = ['baidu.com', 'dailyview.tw', 'televisionstats.com', 'www.fundex.co.kr'];
  var labels = { 'baidu.com': '百度', 'dailyview.tw': 'DailyView', 'televisionstats.com': 'TV Stats', 'www.fundex.co.kr': 'Fundex' };

  var html = '<div class="test-result-header">' + ts + ' 测试结果</div>';
  html += '<table class="test-table"><thead><tr><th>站点</th><th>直连</th>';
  if (hasProxy) html += '<th>代理</th>';
  html += '</tr></thead><tbody>';

  for (var i = 0; i < sites.length; i++) {
    var site = sites[i];
    var direct = data.direct[site];
    var proxy = data.proxy[site];
    html += '<tr><td>' + labels[site] + '</td>';
    html += formatResult(direct);
    if (hasProxy) html += formatResult(proxy);
    html += '</tr>';
  }
  html += '</tbody></table>';

  // 汇总信息
  var directAllOk = sites.every(function(s) { return data.direct[s] && data.direct[s].success; });
  if (hasProxy) {
    var proxyAllOk = sites.every(function(s) { return data.proxy[s] && data.proxy[s].success; });
    html += '<div class="test-summary">';
    html += '<span class="' + (directAllOk ? 'test-summary-ok' : 'test-summary-fail') + '">直连: ' + (directAllOk ? '通' : '部分不通') + '</span>';
    html += '<span class="' + (proxyAllOk ? 'test-summary-ok' : 'test-summary-fail') + '">代理: ' + (proxyAllOk ? '通' : '不通') + '</span>';
    html += '</div>';
  } else {
    html += '<div class="test-summary"><span class="' + (directAllOk ? 'test-summary-ok' : 'test-summary-fail') + '">直连: ' + (directAllOk ? '全部通' : '部分不通') + '</span><span style="color:var(--text-muted);">代理: 未配置</span></div>';
  }

  log.innerHTML = html + log.innerHTML;
}

async function autoDetectProxy() {
  var el = document.getElementById('testResult');
  el.className = 'test-result testing';
  el.textContent = '检测中...';
  setProxyFormLocked(false);

  try {
    var data = await window.electronAPI.detectProxy();
    if (data.found && data.proxy) {
      document.getElementById('settingsProxyUrl').value = data.proxy.url;
      document.getElementById('settingsProxyType').value = data.proxy.type || 'http';
      el.className = 'test-result ok';
      el.textContent = '已发现: ' + data.proxy.url;
      await saveProxyConfig(data.proxy.url, data.proxy.type || 'http');
      updateProxyStatusBadge();
      setProxyFormLocked(true);
    } else {
      el.className = 'test-result fail';
      el.textContent = data.message || '未发现';
    }
  } catch (e) {
    el.className = 'test-result fail';
    el.textContent = '失败: ' + e.message;
  }
}
