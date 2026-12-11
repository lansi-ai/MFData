import { create } from 'zustand';

declare global {
  interface Window {
    electronAPI: any;
  }
}

interface AppState {
  proxy: string;
  proxyType: string;
  apiKey: string;
  version: string;
  changelog: string[];
  colorScheme: string;
  systemAccent: string | null;
  fontScale: number;
  uiScale: number;
  updateInfo: UpdateInfo | null;
  updatePercent: number;
  updateDownloaded: boolean;
  loading: boolean;
  // 页面数据缓存：切换路由后保留已抓取的数据（key 为页面标识）
  pageCache: Record<string, any>;
  setPageCache: (key: string, data: any) => void;
  loadConfig: () => Promise<void>;
  saveProxy: (url: string, type: string) => Promise<void>;
  setApiKey: (key: string) => Promise<void>;
  setFontScale: (percent: number) => void;
  setUiScale: (percent: number) => void;
  saveDisplayScale: (fontScale: number, uiScale: number) => Promise<void>;
  setVersion: (v: string) => void;
}

interface UpdateInfo { version: string; releaseDate?: string; releaseNotes?: string; }

export const useAppStore = create<AppState>((set) => ({
  proxy: '',
  proxyType: 'http',
  apiKey: '',
  version: '1.0.0',
  changelog: [],
  colorScheme: 'light',
  systemAccent: null,
  fontScale: 100,
  uiScale: 100,
  updateInfo: null,
  updatePercent: 0,
  updateDownloaded: false,
  loading: true,
  pageCache: {},

  setPageCache: (key, data) => set((s) => ({ pageCache: { ...s.pageCache, [key]: data } })),

  loadConfig: async () => {
    try {
      const cfg = await window.electronAPI.getConfig();
      set({
        proxy: cfg.proxy || '',
        proxyType: cfg.proxyType || 'http',
        apiKey: cfg.deepseekApiKey || '',
        colorScheme: cfg.theme || 'light',
        fontScale: Number(cfg.fontScale || 100),
        uiScale: Number(cfg.uiScale || 100),
        loading: false,
      });
    } catch { set({ loading: false }); }
  },

  saveProxy: async (url, type) => {
    set({ proxy: url, proxyType: type });
    await window.electronAPI.saveConfig({ proxy: url, proxyType: type });
  },

  setApiKey: async (key) => {
    set({ apiKey: key });
    await window.electronAPI.saveConfig({ deepseekApiKey: key });
  },

  setFontScale: (percent) => set({ fontScale: percent }),
  setUiScale: (percent) => set({ uiScale: percent }),

  saveDisplayScale: async (fontScale, uiScale) => {
    set({ fontScale, uiScale });
    await window.electronAPI.saveConfig({ fontScale, uiScale });
  },

  setVersion: (v) => set({ version: v }),
}));
