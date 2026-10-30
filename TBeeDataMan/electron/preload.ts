const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  fetch: (params: any) => ipcRenderer.invoke('api:fetch', params),
  exportExcel: (params: any) => ipcRenderer.invoke('api:export', params),
  tvFetch: (params: any) => ipcRenderer.invoke('api:tv:fetch', params),
  tvExport: (params: any) => ipcRenderer.invoke('api:tv:export', params),
  fundexFetch: (params: any) => ipcRenderer.invoke('api:fundex:fetch', params),
  fundexExport: (params: any) => ipcRenderer.invoke('api:fundex:export', params),
  achikochiFetch: (params: any) => ipcRenderer.invoke('api:achikochi:fetch', params),
  achikochiExport: (params: any) => ipcRenderer.invoke('api:achikochi:export', params),
  datasourceFetch: (params: any) => ipcRenderer.invoke('api:datasource:fetch', params),
  datasourceExport: (params: any) => ipcRenderer.invoke('api:datasource:export', params),
  openExternal: (url: string) => ipcRenderer.invoke('api:open-external', url),
  getTopics: () => ipcRenderer.invoke('api:topics'),
  getConfig: () => ipcRenderer.invoke('api:config:get'),
  saveConfig: (params: any) => ipcRenderer.invoke('api:config:save', params),
  testProxy: (params: any) => ipcRenderer.invoke('api:test-proxy', params),
  detectProxy: () => ipcRenderer.invoke('api:detect-proxy'),
  getHistory: () => ipcRenderer.invoke('api:history'),
  getVersion: () => ipcRenderer.invoke('api:version'),
  checkUpdate: () => ipcRenderer.invoke('api:check-update'),
  downloadUpdate: () => ipcRenderer.invoke('api:download-update'),
  installUpdate: () => ipcRenderer.invoke('api:install-update'),
  openFile: (filepath: string) => ipcRenderer.invoke('api:open-file', filepath),
  openHistoryFile: (filename: string) => ipcRenderer.invoke('api:open-history-file', filename),
  getErrorLog: () => ipcRenderer.invoke('api:error-log:get'),
  clearErrorLog: () => ipcRenderer.invoke('api:error-log:clear'),

  getSystemTheme: () => ipcRenderer.invoke('api:system-theme'),
  setWindowMaterial: (material: 'mica' | 'acrylic') => ipcRenderer.invoke('window:setMaterial', material),

  windowMinimize: () => ipcRenderer.invoke('window:minimize'),
  windowMaximize: () => ipcRenderer.invoke('window:maximize'),
  windowClose: () => ipcRenderer.invoke('window:close'),
  windowIsMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  onWindowMaximizeChange: (callback: Function) => {
    const handler = (_event: any, isMax: boolean) => callback(isMax);
    ipcRenderer.on('window:maximizeChange', handler);
    return handler;
  },
  offWindowMaximizeChange: (handler: any) => { ipcRenderer.removeListener('window:maximizeChange', handler); },

  onFetchProgress: (callback: Function) => {
    const handler = (_event: any, data: any) => callback(data);
    ipcRenderer.on('fetch:progress', handler); return handler;
  },
  offFetchProgress: (handler: any) => { ipcRenderer.removeListener('fetch:progress', handler); },
  onUpdateStatus: (callback: Function) => {
    const handler = (_event: any, data: any) => callback(data);
    ipcRenderer.on('update:status', handler); return handler;
  },
  offUpdateStatus: (handler: any) => { ipcRenderer.removeListener('update:status', handler); },
  onUpdateAvailable: (callback: Function) => {
    const handler = (_event: any, data: any) => callback(data);
    ipcRenderer.on('update:available', handler); return handler;
  },
  offUpdateAvailable: (handler: any) => { ipcRenderer.removeListener('update:available', handler); },
  onUpdateProgress: (callback: Function) => {
    const handler = (_event: any, data: any) => callback(data);
    ipcRenderer.on('update:progress', handler); return handler;
  },
  offUpdateProgress: (handler: any) => { ipcRenderer.removeListener('update:progress', handler); },
  onUpdateDownloaded: (callback: Function) => {
    const handler = () => callback();
    ipcRenderer.on('update:downloaded', handler); return handler;
  },
  offUpdateDownloaded: (handler: any) => { ipcRenderer.removeListener('update:downloaded', handler); },
  onUpdateError: (callback: Function) => {
    const handler = (_event: any, data: any) => callback(data);
    ipcRenderer.on('update:error', handler); return handler;
  },
  offUpdateError: (handler: any) => { ipcRenderer.removeListener('update:error', handler); },
});

export {};
