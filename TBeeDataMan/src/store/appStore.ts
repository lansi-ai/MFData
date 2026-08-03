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
  colorScheme: string;
  systemAccent: string | null;
  updateInfo: UpdateInfo | null;
  updatePercent: number;
  updateDownloaded: boolean;
  loading: boolean;
  loadConfig: () => Promise<void>;
  saveProxy: (url: string, type: string) => Promise<void>;
  setApiKey: (key: string) => Promise<void>;
  setVersion: (v: string) => void;
}

interface UpdateInfo { version: string; releaseDate?: string; releaseNotes?: string; }

export const useAppStore = create<AppState>((set) => ({
  proxy: '',
  proxyType: 'http',
  apiKey: '',
  version: '1.0.0',
  colorScheme: 'light',
  systemAccent: null,
  updateInfo: null,
  updatePercent: 0,
  updateDownloaded: false,
  loading: true,

  loadConfig: async () => {
    try {
      const cfg = await window.electronAPI.getConfig();
      set({
        proxy: cfg.proxy || '',
        proxyType: cfg.proxyType || 'http',
        apiKey: cfg.deepseekApiKey || '',
        colorScheme: cfg.theme || 'light',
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

  setVersion: (v) => set({ version: v }),
}));
