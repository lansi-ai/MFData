// ========== Fundex 抓取逻辑 ==========
var fundexData = [];

async function startFundexFetch() {
  var btn = document.getElementById('btnFundexFetch');
  btn.disabled = true;
  btn.textContent = '抓取中...';

  document.getElementById('fundexStatusBar').className = 'status-bar info';
  document.getElementById('fundexStatusBar').innerHTML = '<span class="spinner"></span>正在抓取 Fundex 排行数据...';

  try {
    var data = await window.electronAPI.fundexFetch({
      proxy: getProxyUrl(),
      proxyType: getProxyType(),
    });
    if (data.success) {
      fundexData = data.items;
      document.getElementById('fundexEmptyCard').style.display = 'none';
      document.getElementById('fundexDataCard').style.display = 'block';
      renderFundexTable(data.items);
      document.getElementById('fundexStatusBar').className = 'status-bar success';
      document.getElementById('fundexStatusBar').innerHTML = '成功！共 ' + data.count + ' 条';
    } else {
      document.getElementById('fundexStatusBar').className = 'status-bar error';
      document.getElementById('fundexStatusBar').innerHTML = '抓取失败: ' + (data.error || '未知错误');
    }
  } catch (e) {
    document.getElementById('fundexStatusBar').className = 'status-bar error';
    document.getElementById('fundexStatusBar').innerHTML = '抓取失败: ' + e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = '抓取数据';
  }
}

function renderFundexItemRow(item) {
  return '<tr>' +
    '<td style="text-align:center;"><span class="rank-badge ' + getRankClass(item.rank) + '">' + item.rank + '</span></td>' +
    '<td>' + escapeHtml(item.title || '-') + '</td>' +
    '<td style="font-size:12px;color:var(--text-secondary);">' + escapeHtml(item.engTitle || '-') + '</td>' +
    '<td style="text-align:center;">' + escapeHtml(item.type || '-') + '</td>' +
    '<td style="text-align:center;font-size:12px;">' + escapeHtml(item.date || '-') + '</td>' +
    '<td style="text-align:center;">' + escapeHtml(item.network || '-') + '</td>' +
    '<td style="text-align:center;font-weight:600;color:var(--primary);">' + (item.buzzWorthiness || '-') + '</td>' +
    '</tr>';
}

function renderFundexTable(items) {
  fundexData = items;
  document.getElementById('fundexDataSummary').innerHTML =
    '<div class="summary-item"><div class="num">' + items.length + '</div><div class="label">数据条数</div></div>' +
    '<div class="summary-item"><div class="num">Fundex</div><div class="label">数据源</div></div>';

  if (items.length === 0) {
    document.getElementById('fundexTableBody').innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:#aaa;">暂无数据</td></tr>';
    return;
  }

  document.getElementById('fundexTableBody').innerHTML = items.map(renderFundexItemRow).join('');
}

async function exportFundexData() {
  if (fundexData.length === 0) {
    document.getElementById('fundexStatusBar').className = 'status-bar error';
    document.getElementById('fundexStatusBar').innerHTML = '没有数据可导出';
    return;
  }

  var btn = document.getElementById('btnFundexExport');
  btn.disabled = true;
  btn.textContent = '导出中...';

  try {
    var result = await window.electronAPI.fundexExport({ items: fundexData });
    if (result.success) {
      document.getElementById('fundexStatusBar').className = 'status-bar success';
      document.getElementById('fundexStatusBar').innerHTML = 'Excel 已保存<br>' + result.filename + '<br>' + result.filepath;
      if (window.electronAPI.openFile) window.electronAPI.openFile(result.filepath);
    } else {
      document.getElementById('fundexStatusBar').className = 'status-bar error';
      document.getElementById('fundexStatusBar').innerHTML = '导出失败: ' + result.error;
    }
  } catch (e) {
    document.getElementById('fundexStatusBar').className = 'status-bar error';
    document.getElementById('fundexStatusBar').innerHTML = '导出请求失败: ' + e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = '导出 Excel';
  }
}

function clearFundexAll() {
  fundexData = [];
  document.getElementById('fundexTableBody').innerHTML = '';
  document.getElementById('fundexDataSummary').innerHTML = '';
  document.getElementById('fundexDataCard').style.display = 'none';
  document.getElementById('fundexEmptyCard').style.display = 'block';
  document.getElementById('fundexStatusBar').className = 'status-bar';
  document.getElementById('fundexStatusBar').innerHTML = '';
}
