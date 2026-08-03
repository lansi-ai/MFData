const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');

// 打包后 __dirname = resources/app/dist-electron，配置文件在上级目录 resources/app/
const appRoot = path.join(__dirname, '..');

function getUpdateUrl(): string {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(appRoot, 'version.json'), 'utf-8'));
    return v.updateUrl || '';
  } catch { return ''; }
}

function getProxyConfig(): string | null {
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(appRoot, 'config.json'), 'utf-8'));
    return cfg.proxy || null;
  } catch { return null; }
}

function applyProxy(): void {
  const proxyUrl = getProxyConfig();
  if (proxyUrl) {
    process.env.HTTP_PROXY = proxyUrl;
    process.env.HTTPS_PROXY = proxyUrl;
  }
}

function setupAutoUpdater(mainWindow: any): void {
  applyProxy();
  // 开发模式（未打包）下也允许检查更新
  autoUpdater.forceDevUpdateConfig = true;

  // 调试日志：记录更新检查过程（测试用，正式版可移除）
  const logFile = path.join(require('os').tmpdir(), 'beedata-updater-debug.log');
  function log(msg: string) {
    try { fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${msg}\n`); } catch {}
  }
  log('setupAutoUpdater: feedUrl=' + getUpdateUrl());

  const feedUrl = getUpdateUrl();
  if (feedUrl) {
    autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl });
  }

  autoUpdater.autoDownload = false;

  autoUpdater.on('checking-for-update', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update:status', { event: 'checking' });
    }
  });

  autoUpdater.on('update-available', (info) => {
    log('update-available: ' + info.version);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update:available', {
        version: info.version,
        releaseDate: info.releaseDate,
        releaseNotes: info.releaseNotes,
      });
    }
  });

  autoUpdater.on('update-not-available', () => {
    log('update-not-available');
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
    log('error: ' + (err.message || String(err)));
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update:error', { message: err.message || String(err) });
    }
  });

  setTimeout(() => {
    if (getUpdateUrl()) {
      log('calling checkForUpdates...');
      autoUpdater.checkForUpdates().then(() => log('checkForUpdates resolved')).catch((e: any) => { log('checkForUpdates rejected: ' + (e.message || String(e))); });
    } else {
      log('no updateUrl, skip');
    }
  }, 5000);
}

function checkForUpdate(): Promise<any> {
  applyProxy();
  // 开发模式（未打包）下也允许检查更新
  autoUpdater.forceDevUpdateConfig = true;
  const feedUrl = getUpdateUrl();
  if (feedUrl) {
    autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl });
  }
  return autoUpdater.checkForUpdates();
}

function downloadUpdate(): Promise<any> {
  return autoUpdater.downloadUpdate();
}

function quitAndInstall(): void {
  autoUpdater.quitAndInstall(false, true);
}

module.exports = { setupAutoUpdater, checkForUpdate, downloadUpdate, quitAndInstall, getUpdateUrl };
export {};
