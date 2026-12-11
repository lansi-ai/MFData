import { NavLink, Stack, Text, Box, rem } from '@mantine/core';
import {
  IconHome, IconChartBar, IconDeviceTv, IconFlag, IconBroadcast,
  IconRobot, IconSettings, IconClipboard, IconAlertTriangle, IconMessageCircle,
} from '@tabler/icons-react';

const items = [
  { path: '/',          label: '首页',           icon: IconHome },
  { path: '/dailyview', label: '台湾',        icon: IconChartBar },
  { path: '/tvstats',   label: '欧美',        icon: IconDeviceTv },
  { path: '/fundex',    label: '韩国',        icon: IconFlag },
  { path: '/achikochi', label: '日本',        icon: IconBroadcast },
  { path: '/datasource',label: '推荐数据源',       icon: IconRobot },
  { path: '__xhs__',    label: '小红书舆情',       icon: IconMessageCircle },
  { path: '/settings',  label: '全局设置',         icon: IconSettings },
  { path: '/history',   label: '抓取记录',         icon: IconClipboard },
  { path: '/errorlog',  label: '错误日志',         icon: IconAlertTriangle },
];

interface Props {
  activePath: string;
  onNavigate: (path: string) => void;
  colorScheme: string;
}

export default function Sidebar({ activePath, onNavigate, colorScheme }: Props) {
  const dark = colorScheme === 'dark';

  /**
   * Win11 侧边栏纯色背景规范
   */
  const glassStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    background: dark ? '#14141c' : '#f0f0f5',
    // 1px 白色半透明右边界，强化侧边与主区分层
    borderRight: dark
      ? '1px solid rgba(255,255,255,0.08)'
      : '1px solid rgba(0,0,0,0.06)',
    // Win11 Fluent 圆角右边缘
    borderRadius: '0 12px 12px 0',
    overflow: 'hidden',
    boxShadow: dark
      ? '2px 0 20px rgba(0,0,0,0.20)'
      : '2px 0 14px rgba(0,0,0,0.04)',
  };

  return (
    <Box style={glassStyle}>
      {/* ========== 导航列表 ========== */}
      <Stack gap={2} pt={10} px={4} style={{ flex: 1, overflow: 'hidden' }}>
        {items.map((item) => {
          if (item.path === '__xhs__') {
            const active = activePath.startsWith('/xhs');
            return (
              <NavLink
                key={item.path}
                active={active}
                defaultOpened
                label={<Text size="sm" fw={active ? 600 : 400}>{item.label}</Text>}
                leftSection={<item.icon size={18} stroke={active ? 2.25 : 1.5} style={{ opacity: active ? 1 : 0.55 }} />}
                onClick={() => onNavigate('/xhs')}
                variant={active ? 'light' : 'subtle'}
                color="accent"
                style={{ borderRadius: rem(8) }}
                childrenOffset={22}
              >
                <NavLink
                  label={<Text size="sm">舆情看板</Text>}
                  active={activePath === '/xhs'}
                  onClick={() => onNavigate('/xhs')}
                  variant={activePath === '/xhs' ? 'light' : 'subtle'}
                  color="accent"
                  style={{ borderRadius: rem(8) }}
                />
                <NavLink
                  label={<Text size="sm">笔记与复核</Text>}
                  active={activePath === '/xhs/notes'}
                  onClick={() => onNavigate('/xhs/notes')}
                  variant={activePath === '/xhs/notes' ? 'light' : 'subtle'}
                  color="accent"
                  style={{ borderRadius: rem(8) }}
                />
                <NavLink
                  label={<Text size="sm">采集历史</Text>}
                  active={activePath.startsWith('/xhs/history')}
                  onClick={() => onNavigate('/xhs/history')}
                  variant={activePath === '/xhs/history' ? 'light' : 'subtle'}
                  color="accent"
                  style={{ borderRadius: rem(8) }}
                />
                <NavLink
                  label={<Text size="sm">官方账号</Text>}
                  active={activePath === '/xhs/accounts'}
                  onClick={() => onNavigate('/xhs/accounts')}
                  variant={activePath === '/xhs/accounts' ? 'light' : 'subtle'}
                  color="accent"
                  style={{ borderRadius: rem(8) }}
                />
              </NavLink>
            );
          }
          const active = activePath === item.path;
          return (
            <NavLink
              key={item.path}
              active={active}
              label={
                <Text
                  size="sm"
                  fw={active ? 600 : 400}
                  style={{ letterSpacing: '-0.01em' }}
                >
                  {item.label}
                </Text>
              }
              leftSection={
                <item.icon
                  size={18}
                  stroke={active ? 2.25 : 1.5}
                  style={{
                    opacity: active ? 1 : 0.55,
                    transition: 'opacity 60ms ease, transform 60ms ease',
                    filter: active
                      ? 'drop-shadow(0 0 8px rgba(91,106,240,0.25))'
                      : undefined,
                  }}
                />
              }
              onClick={() => onNavigate(item.path)}
              variant={active ? 'light' : 'subtle'}
              color="accent"
              style={{ borderRadius: rem(8) }}
            />
          );
        })}
      </Stack>

      {/* ========== 底部品牌水印 ========== */}
      <Box px="sm" pb="md" pt="xs" style={{ textAlign: 'center' }}>
        <Text
          size="xs"
          c="dimmed"
          opacity={0.25}
          style={{ letterSpacing: '0.05em' }}
        >
          蜜蜂数据
        </Text>
      </Box>
    </Box>
  );
}
