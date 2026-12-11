import { MantineProvider } from '@mantine/core';
import { HashRouter, Routes, Route } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { theme } from './theme';
import { useAppStore } from './store/appStore';
import { applyFontScale, applyUiScale } from './utils/display';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import DailyView from './pages/DailyView';
import TVStats from './pages/TVStats';
import Fundex from './pages/Fundex';
import Achikochi from './pages/Achikochi';
import Datasource from './pages/Datasource';
import XhsMonitor from './pages/XhsMonitor';
import XhsNotes from './pages/XhsNotes';
import XhsHistory from './pages/XhsHistory';
import XhsAccounts from './pages/XhsAccounts';
import Settings from './pages/Settings';
import History from './pages/History';
import ErrorLog from './pages/ErrorLog';
import './globals.css';

export default function App() {
  const loadConfig = useAppStore((s) => s.loadConfig);
  const colorScheme = useAppStore((s) => s.colorScheme);
  const fontScale = useAppStore((s) => s.fontScale);
  const uiScale = useAppStore((s) => s.uiScale);
  const [scheme, setScheme] = useState<'light' | 'dark'>('light');

  // 字体大小 / 界面大小全局生效
  useEffect(() => { applyFontScale(fontScale); }, [fontScale]);
  useEffect(() => { applyUiScale(uiScale); }, [uiScale]);

  useEffect(() => {
    (async () => {
      // 1. Load saved config first
      await useAppStore.getState().loadConfig();
      const saved = useAppStore.getState().colorScheme;

      // 2. Detect system theme
      try {
        const sys = await window.electronAPI.getSystemTheme();
        const sysDark = sys?.dark;
        const accent = sys?.accent;

        // If no saved preference, follow system
        if (!saved || saved === 'light') {
          const resolved = sysDark ? 'dark' : 'light';
          useAppStore.setState({ colorScheme: resolved, systemAccent: accent });
          setScheme(resolved);
          // Apply window material
          window.electronAPI.setWindowMaterial(resolved === 'dark' ? 'acrylic' : 'mica').catch(() => {});
        } else {
          setScheme(saved as 'light' | 'dark');
          window.electronAPI.setWindowMaterial(saved === 'dark' ? 'acrylic' : 'mica').catch(() => {});
        }
      } catch {
        setScheme((saved as 'light' | 'dark') || 'light');
      }
    })();
  }, []);

  useEffect(() => {
    setScheme(colorScheme as 'light' | 'dark');
  }, [colorScheme]);

  return (
    <MantineProvider theme={theme} defaultColorScheme={scheme} forceColorScheme={scheme}>
      <HashRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/dailyview" element={<DailyView />} />
            <Route path="/tvstats" element={<TVStats />} />
            <Route path="/fundex" element={<Fundex />} />
            <Route path="/achikochi" element={<Achikochi />} />
            <Route path="/datasource" element={<Datasource />} />
            <Route path="/xhs" element={<XhsMonitor />} />
            <Route path="/xhs/notes" element={<XhsNotes />} />
            <Route path="/xhs/history" element={<XhsHistory />} />
            <Route path="/xhs/history/:runId" element={<XhsHistory />} />
            <Route path="/xhs/accounts" element={<XhsAccounts />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/history" element={<History />} />
            <Route path="/errorlog" element={<ErrorLog />} />
          </Routes>
        </Layout>
      </HashRouter>
    </MantineProvider>
  );
}
