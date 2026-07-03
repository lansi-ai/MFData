const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');

// 读取 version.json 中的 updateUrl
function getUpdateUrl() {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(__dirname, 'version.json'), 'utf-8'));
    return v.updateUrl || '';
  } catch { return ''; }
}

// 读取代理配置
function getProxyConfig() {
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf-8'));
    return cfg.proxy || null;
  } catch { return null; }
}

function applyProxy() {
  const proxyUrl = getProxyConfig();
  if (proxyUrl) {
    process.env.HTTP_PROXY = proxyUrl;
    process.env.HTTPS_PROXY = proxyUrl;
  }
}

function setupAutoUpdater(mainWindow) {
  applyProxy();

  const feedUrl = getUpdateUrl();
  if (feedUrl) {
    autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl });
  }

  // 禁止自动下载，由用户确认
  autoUpdater.autoDownload = false;

  autoUpdater.on('checking-for-update', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update:status', { event: 'checking' });
    }
  });

  autoUpdater.on('update-available', (info) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update:available', {
        version: info.version,
        releaseDate: info.releaseDate,
        releaseNotes: info.releaseNotes,
      });
    }
  });

  autoUpdater.on('update-not-available', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update:status', { event: 'not-available' });
    }
  });

  autoUpdater.on('download-progress', (progress) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update:progress', {
        percent: Math.round(progress.percent),
        transferred: progress.transferred,
        total: progress.total,
        bytesPerSecond: progress.bytesPerSecond,
      });
    }
  });

  autoUpdater.on('update-downloaded', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update:downloaded');
    }
  });

  autoUpdater.on('error', (err) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update:error', { message: err.message || String(err) });
    }
  });

  // 启动后 5 秒自动检查一次
  setTimeout(() => {
    if (getUpdateUrl()) {
      autoUpdater.checkForUpdates().catch(() => {});
    }
  }, 5000);
}

function checkForUpdate() {
  applyProxy();
  const feedUrl = getUpdateUrl();
  if (feedUrl) {
    autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl });
  }
  return autoUpdater.checkForUpdates();
}

function downloadUpdate() {
  return autoUpdater.downloadUpdate();
}

function quitAndInstall() {
  autoUpdater.quitAndInstall(false, true);
}

module.exports = { setupAutoUpdater, checkForUpdate, downloadUpdate, quitAndInstall, getUpdateUrl };
