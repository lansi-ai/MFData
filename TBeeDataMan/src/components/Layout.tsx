import { ReactNode, useEffect, useState, useCallback, useRef } from 'react';
import { AppShell, ActionIcon, Group, Text, Badge, Tooltip, Box, Notification, Stack } from '@mantine/core';
import {
  IconSun, IconMoon, IconPlug, IconPlugOff,
  IconMinus, IconCrop, IconSquare, IconX,
} from '@tabler/icons-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAppStore } from '../store/appStore';
import Sidebar from './Sidebar';
import UpdateModal from './UpdateModal';

export default function Layout({ children }: { children: ReactNode }) {
  const { colorScheme, proxy, version, changelog, loadConfig } = useAppStore();
  const dark = colorScheme === 'dark';
  const [hasProxy, setHasProxy] = useState(false);
  const [showUpdate, setShowUpdate] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const manualCheckRef = useRef(false);
  const msgTimerRef = useRef<any>(null);
  const navigate = useNavigate();
  const location = useLocation();

  function showUpdateMsg(msg: string) {
    setUpdateMsg(msg);
    if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
    msgTimerRef.current = setTimeout(() => setUpdateMsg(null), 3500);
  }

  const toggleTheme = useCallback(() => {
    const next = dark ? 'light' : 'dark';
    useAppStore.setState({ colorScheme: next });
    window.electronAPI.saveConfig({ theme: next });
    // Switch window material: mica for light, acrylic for dark
    window.electronAPI.setWindowMaterial(next === 'dark' ? 'acrylic' : 'mica').catch(() => {});
  }, [dark]);

  useEffect(() => {
    loadConfig();
    loadVersion();
    setupUpdateListeners();
    setupWindowListeners();
    (async () => { try { setIsMaximized(await window.electronAPI.windowIsMaximized()); } catch {} })();
  }, []);

  useEffect(() => { setHasProxy(!!proxy); }, [proxy]);

  async function loadVersion() {
    try { const v = await window.electronAPI.getVersion(); useAppStore.setState({ version: v.version, changelog: v.changelog || [] }); } catch {}
  }

  function setupUpdateListeners() {
    if (!window.electronAPI) return;
    window.electronAPI.onUpdateAvailable((info: any) => { setShowUpdate(true); useAppStore.setState({ updateInfo: info }); });
    window.electronAPI.onUpdateStatus((data: any) => {
      if (data.event === 'checking') {
        if (manualCheckRef.current) showUpdateMsg('正在检查更新…');
      } else if (data.event === 'not-available') {
        setShowUpdate(false);
        if (manualCheckRef.current) showUpdateMsg('当前已是最新版本');
        manualCheckRef.current = false;
      }
    });
    window.electronAPI.onUpdateProgress((data: any) => { useAppStore.setState({ updatePercent: data.percent || 0 }); });
    window.electronAPI.onUpdateDownloaded(() => { useAppStore.setState({ updateDownloaded: true }); });
    window.electronAPI.onUpdateError(() => {
      setShowUpdate(false);
      if (manualCheckRef.current) showUpdateMsg('检查更新失败');
      manualCheckRef.current = false;
    });
  }

  function setupWindowListeners() {
    if (!window.electronAPI) return;
    window.electronAPI.onWindowMaximizeChange((isMax: boolean) => { setIsMaximized(isMax); });
  }

  function checkUpdate() { manualCheckRef.current = true; window.electronAPI.checkUpdate(); }

  return (
    <>
      <AppShell
        header={{ height: 40 }}
        navbar={{ width: 220, breakpoint: 'sm' }}
        padding={0}
      >
        {/* ========== Custom Titlebar ========== */}
        <AppShell.Header
          className="titlebar"
          style={{
            height: 40,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 0 0 16px',
            borderBottom: dark
              ? '1px solid rgba(255,255,255,0.06)'
              : '1px solid rgba(0,0,0,0.05)',
            background: dark ? '#181822' : '#f0f0f5',
          }}
        >
          {/* Left: Brand */}
          <Group gap={10} className="no-drag">
            <Text fw={600} size="sm" className="t-primary" style={{ letterSpacing: '-0.01em' }}>
              蜜蜂数据
            </Text>
            <Tooltip
              label={
                changelog.length > 0 ? (
                  <Stack gap={2}>
                    {changelog.map((item, i) => (
                      <Text size="xs" key={i}>{i + 1}、{item}</Text>
                    ))}
                  </Stack>
                ) : '暂无更新记录'
              }
              withArrow
              maw={360}
              position="bottom-start"
              transitionProps={{ transition: 'fade', duration: 120 }}
            >
              <Badge size="xs" variant="light" color="accent" radius="sm" style={{ fontWeight: 500, cursor: 'help' }}>
                v{version}
              </Badge>
            </Tooltip>
            {hasProxy ? (
              <Tooltip label={`代理: ${proxy}`}>
                <IconPlug size={14} color={dark ? 'var(--mantine-color-teal-4)' : 'var(--mantine-color-teal-6)'} />
              </Tooltip>
            ) : (
              <Tooltip label="未配置代理">
                <IconPlugOff size={14} color={dark ? 'var(--mantine-color-gray-4)' : 'var(--mantine-color-gray-5)'} />
              </Tooltip>
            )}
          </Group>

          {/* Center drag area */}
          <Box style={{ flex: 1 }} />

          {/* Right: Actions + Window controls */}
          <Group gap={0} className="no-drag">
            <Text
              size="xs"
              className="t-helper"
              style={{ cursor: 'pointer', padding: '0 10px', lineHeight: '40px', transition: 'color 60ms ease' }}
              onClick={checkUpdate}
            >
              检查更新
            </Text>
            <ActionIcon variant="subtle" size="sm" mx={2} onClick={toggleTheme} title={dark ? '亮色模式' : '暗黑模式'}>
              {dark ? <IconSun size={16} /> : <IconMoon size={16} />}
            </ActionIcon>

            {/* Window controls */}
            <button className="win-btn" onClick={() => window.electronAPI.windowMinimize()} title="最小化">
              <IconMinus size={12} />
            </button>
            <button
              className="win-btn"
              onClick={async () => { const max = await window.electronAPI.windowMaximize(); setIsMaximized(max); }}
              title={isMaximized ? '还原' : '最大化'}
            >
              {isMaximized ? <IconCrop size={12} /> : <IconSquare size={11} />}
            </button>
            <button className="win-btn close" onClick={() => window.electronAPI.windowClose()} title="关闭">
              <IconX size={14} />
            </button>
          </Group>
        </AppShell.Header>

        {/* ========== Win11 Frosted Glass Sidebar ========== */}
        <AppShell.Navbar p={0} className="navbar-glass">
          <Sidebar activePath={location.pathname} onNavigate={navigate} colorScheme={colorScheme} />
        </AppShell.Navbar>

        {/* ========== 主页面基底 ========== */}
        <AppShell.Main
          style={{
            background: dark ? '#1a1a24' : '#f5f5fa',
            height: '100dvh',
            overflow: 'hidden',
          }}
        >
          {/* 宽松留白：上下左右统一 28px */}
          <div style={{ padding: 28, height: '100%', overflow: 'auto' }}>
            {children}
          </div>
        </AppShell.Main>
      </AppShell>
      <UpdateModal opened={showUpdate} onClose={() => setShowUpdate(false)} />
      {updateMsg && (
        <Box style={{ position: 'fixed', top: 48, right: 12, zIndex: 1000, boxShadow: 'var(--mantine-shadow-md)' }}>
          <Notification color="teal" title="更新检查" onClose={() => setUpdateMsg(null)}>
            {updateMsg}
          </Notification>
        </Box>
      )}
    </>
  );
}
