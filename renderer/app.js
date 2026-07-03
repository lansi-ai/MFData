// ========== 全局状态 ==========
let globalProxy = { url: '', type: 'http' };
let fetchedData = [];
let topicList = [];
let lastExportFile = '';
let currentTheme = 'light';

// ========== 主题 ==========
function applyTheme(theme) {
  currentTheme = theme;
  document.body.dataset.theme = theme;
  document.getElementById('themeToggle').textContent = theme === 'dark' ? '☾' : '☀';
  document.getElementById('themeToggle').title = theme === 'dark' ? '切换到亮色主题' : '切换到暗黑主题';
}

async function toggleTheme() {
  const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
  applyTheme(newTheme);
  try {
    const cfg = await window.electronAPI.getConfig();
    await window.electronAPI.saveConfig({ proxy: cfg.proxy || '', proxyType: cfg.proxyType || 'http', theme: newTheme });
  } catch (e) { /* ignore */ }
}

async function loadTheme() {
  try {
    const cfg = await window.electronAPI.getConfig();
    applyTheme(cfg.theme || 'light');
  } catch (e) { applyTheme('light'); }
}

// ========== 工具函数 ==========
function getTopicName(topicId) {
  const t = topicList.find(x => x.id === String(topicId));
  return t ? t.name : `话题 #${topicId}`;
}

function setStatus(type, msg) {
  const bar = document.getElementById('statusBar');
  bar.className = 'status-bar ' + type;
  bar.innerHTML = msg;
}

function clearStatus() {
  const bar = document.getElementById('statusBar');
  bar.className = 'status-bar';
  bar.innerHTML = '';
}

function getRankClass(rank) {
  if (rank === 1) return 'rank-1';
  if (rank === 2) return 'rank-2';
  if (rank === 3) return 'rank-3';
  if (rank <= 10) return 'rank-4-10';
  return '';
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ========== 导航 ==========
function setupNavigation() {
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => {
      const pageId = item.getAttribute('data-page');
      if (!pageId) return;

      document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
      document.querySelectorAll('.nav-item[data-page="'+pageId+'"]').forEach(n => n.classList.add('active'));

      document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
      document.getElementById(pageId).classList.add('active');

      if (pageId === 'page-dashboard') loadDashboard();
      if (pageId === 'page-settings') refreshSettingsPage();
      if (pageId === 'page-history') loadHistoryPage();
      if (pageId === 'page-datasource') loadDsApiKey();
    });
  });
}

// ========== 代理管理 ==========
async function loadProxyConfig() {
  try {
    const cfg = await window.electronAPI.getConfig();
    globalProxy.url = cfg.proxy || '';
    globalProxy.type = cfg.proxyType || 'http';
    updateProxyIndicator();
  } catch (e) { /* ignore */ }
}

async function saveProxyConfig(url, type) {
  globalProxy.url = url;
  globalProxy.type = type;
  await window.electronAPI.saveConfig({ proxy: url, proxyType: type });
  updateProxyIndicator();
}

function updateProxyIndicator() {
  const el = document.getElementById('proxyIndicator');
  if (globalProxy.url) {
    el.className = 'proxy-indicator on';
    el.innerHTML = '🟢 代理已配置';
  } else {
    el.className = 'proxy-indicator off';
    el.innerHTML = '⚫ 未配置代理';
  }
}

function getProxyUrl() { return globalProxy.url; }
function getProxyType() { return globalProxy.type; }

// ========== 版本检查 ==========
let updateCheckInProgress = false;

async function loadVersion() {
  try {
    const v = await window.electronAPI.getVersion();
    const ver = v.version || '1.0.0';
    document.getElementById('versionNum').textContent = ver;
    const titleEl = document.getElementById('titleVersion');
    if (titleEl) titleEl.textContent = ver;
    const badgeEl = document.getElementById('titleBadge');
    if (badgeEl) badgeEl.textContent = 'v' + ver;
  } catch (e) { /* ignore */ }
}

async function checkUpdate() {
  if (updateCheckInProgress) return;
  updateCheckInProgress = true;
  const el = document.getElementById('sidebarVersion');
  el.innerHTML = '检查中...';
  el.style.color = 'var(--warning)';
  try {
    await window.electronAPI.checkUpdate();
  } catch (e) {
    showModal('检测失败', '', e.message || '无法连接更新服务器', [{ label: '关闭', primary: true }]);
  }
  setTimeout(() => { updateCheckInProgress = false; }, 3000);
}

function setupUpdateListeners() {
  const verEl = document.getElementById('sidebarVersion');

  window.electronAPI.onUpdateStatus((data) => {
    if (data.event === 'checking') {
      verEl.innerHTML = '检查中...';
      verEl.style.color = 'var(--warning)';
    } else if (data.event === 'not-available') {
      verEl.innerHTML = '已是最新';
      verEl.style.color = 'var(--success)';
      setTimeout(() => {
        verEl.innerHTML = '检查更新';
        verEl.style.color = '#555f7a';
      }, 3000);
    }
  });

  window.electronAPI.onUpdateAvailable((data) => {
    verEl.innerHTML = '有新版本!';
    verEl.style.color = '#e74c3c';
    showModal('发现新版本', `v${data.version}`,
      (data.releaseNotes || '') + '<br><br>是否立即下载更新？',
      [
        { label: '稍后', onClick: () => {
          verEl.innerHTML = '有新版本!';
          verEl.style.color = '#e74c3c';
        }},
        { label: '立即下载', primary: true, onClick: async () => {
          verEl.innerHTML = '准备下载...';
          // 显示进度条
          document.getElementById('dlBar').style.width = '0%';
          document.getElementById('dlPercent').textContent = '0%';
          document.getElementById('downloadModal').style.display = 'block';
          try {
            await window.electronAPI.downloadUpdate();
          } catch (e) {
            showModal('下载失败', '', e.message || '未知错误', [{ label: '关闭', primary: true }]);
            verEl.innerHTML = '检查更新';
            verEl.style.color = '#555f7a';
          }
        }}
      ]);
  });

  let downloadModalId = null;
  window.electronAPI.onUpdateProgress((data) => {
    verEl.innerHTML = `下载 ${data.percent}%`;
    // 显示进度弹窗（首次创建，后续更新）
    if (!document.getElementById('downloadModal')) return;
    document.getElementById('dlPercent').textContent = data.percent + '%';
    const bar = document.getElementById('dlBar');
    if (bar) bar.style.width = data.percent + '%';
  });

  window.electronAPI.onUpdateDownloaded(() => {
    verEl.innerHTML = '安装更新';
    verEl.style.color = '#e74c3c';
    showModal('更新就绪', '',
      '新版本已下载完成。点击"安装"将自动重启应用完成更新（无需手动安装）。',
      [
        { label: '稍后', onClick: () => {
          verEl.innerHTML = '点击安装';
          verEl.style.color = '#e74c3c';
        }},
        { label: '安装', primary: true, onClick: () => {
          window.electronAPI.installUpdate();
        }}
      ]);
  });

  window.electronAPI.onUpdateError((data) => {
    verEl.innerHTML = '检查更新';
    verEl.style.color = '#555f7a';
    showModal('更新出错', '', data.message || '未知错误', [{ label: '关闭', primary: true }]);
  });
}

// ========== 页面初始化 ==========
document.addEventListener('DOMContentLoaded', async () => {
  setupNavigation();
  setupUpdateListeners();
  await loadProxyConfig();
  await loadTheme();
  loadVersion();
  loadDashboard();

  // mobile: tap card to expand/collapse truncated text
  document.addEventListener('click', (e) => {
    if (window.innerWidth > 768) return;
    const td = e.target.closest('td');
    if (!td) return;
    const ex = td.style.overflow !== 'visible';
    td.style.whiteSpace = ex ? 'normal' : 'nowrap';
    td.style.overflow = ex ? 'visible' : 'hidden';
    td.style.textOverflow = ex ? 'unset' : 'ellipsis';
  });

  try {
    topicList = await window.electronAPI.getTopics();
    const select = document.getElementById('topicId');
    select.innerHTML = topicList.map(t =>
      `<option value="${t.id}" ${t.id === '47' ? 'selected' : ''}>${t.id} - ${t.name}</option>`
    ).join('');
  } catch (e) {
    console.error('加载话题列表失败', e);
  }

  const tvDateEl = document.getElementById('tvDate');
  if (tvDateEl) {
    const d = new Date(Date.now() - 86400000);
    tvDateEl.value = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'INPUT') {
    e.preventDefault();
    const activePage = document.querySelector('.page.active');
    if (activePage && activePage.id === 'page-dailyview') { startFetch(); }
  }
});

function showModal(title, sub, body, actions) {
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalSub').textContent = sub || '';
  document.getElementById('modalBody').innerHTML = body || '';
  const ac = document.getElementById('modalActions');
  ac.innerHTML = '';
  (actions || []).forEach(a => {
    const btn = document.createElement('sl-button');
    btn.variant = a.primary ? 'primary' : 'default';
    btn.textContent = a.label;
    btn.onclick = () => { hideModal(); if (a.onClick) a.onClick(); };
    ac.appendChild(btn);
  });
  document.getElementById('modalOverlay').classList.add('show');
}
function hideModal() { document.getElementById('modalOverlay').classList.remove('show'); }
