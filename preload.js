const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  fetch: (params) => ipcRenderer.invoke('api:fetch', params),
  exportExcel: (params) => ipcRenderer.invoke('api:export', params),
  tvFetch: (params) => ipcRenderer.invoke('api:tv:fetch', params),
  tvExport: (params) => ipcRenderer.invoke('api:tv:export', params),
  fundexFetch: (params) => ipcRenderer.invoke('api:fundex:fetch', params),
  fundexExport: (params) => ipcRenderer.invoke('api:fundex:export', params),
  datasourceFetch: (params) => ipcRenderer.invoke('api:datasource:fetch', params),
  datasourceExport: (params) => ipcRenderer.invoke('api:datasource:export', params),
  openExternal: (url) => ipcRenderer.invoke('api:open-external', url),
  getTopics: () => ipcRenderer.invoke('api:topics'),
  getConfig: () => ipcRenderer.invoke('api:config:get'),
  saveConfig: (params) => ipcRenderer.invoke('api:config:save', params),
  testProxy: (params) => ipcRenderer.invoke('api:test-proxy', params),
  detectProxy: () => ipcRenderer.invoke('api:detect-proxy'),
  getHistory: () => ipcRenderer.invoke('api:history'),
  getVersion: () => ipcRenderer.invoke('api:version'),
  checkUpdate: () => ipcRenderer.invoke('api:check-update'),
  downloadUpdate: () => ipcRenderer.invoke('api:download-update'),
  installUpdate: () => ipcRenderer.invoke('api:install-update'),
  openFile: (filepath) => ipcRenderer.invoke('api:open-file', filepath),
  openHistoryFile: (filename) => ipcRenderer.invoke('api:open-history-file', filename),
  onFetchProgress: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('fetch:progress', handler);
    return handler;
  },
  offFetchProgress: (handler) => {
    ipcRenderer.removeListener('fetch:progress', handler);
  },
  // 更新事件监听
  onUpdateStatus: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('update:status', handler);
    return handler;
  },
  offUpdateStatus: (handler) => {
    ipcRenderer.removeListener('update:status', handler);
  },
  onUpdateAvailable: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('update:available', handler);
    return handler;
  },
  offUpdateAvailable: (handler) => {
    ipcRenderer.removeListener('update:available', handler);
  },
  onUpdateProgress: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('update:progress', handler);
    return handler;
  },
  offUpdateProgress: (handler) => {
    ipcRenderer.removeListener('update:progress', handler);
  },
  onUpdateDownloaded: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('update:downloaded', handler);
    return handler;
  },
  offUpdateDownloaded: (handler) => {
    ipcRenderer.removeListener('update:downloaded', handler);
  },
  onUpdateError: (callback) => {
    const handler = (event, data) => callback(data);
    ipcRenderer.on('update:error', handler);
    return handler;
  },
  offUpdateError: (handler) => {
    ipcRenderer.removeListener('update:error', handler);
  },
});
