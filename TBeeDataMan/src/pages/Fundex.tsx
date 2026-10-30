import { useState, useEffect, useMemo } from 'react';
import { Card, Button, Group, Text, Select } from '@mantine/core';
import { IconSearch, IconDownload, IconTrash, IconExternalLink } from '@tabler/icons-react';
import DataTable, { Column } from '../components/DataTable';
import StatusBar from '../components/StatusBar';
import EmptyState from '../components/EmptyState';
import DataSummary from '../components/DataSummary';
import ProxyReminder from '../components/ProxyReminder';
import { useAppStore } from '../store/appStore';
import { useNavigate } from 'react-router-dom';
import type { FundexItem } from '../types';

declare global { interface Window { electronAPI: any; } }

const CACHE_KEY = 'fundex';
const LATEST = 'latest';
// 源站可回查的最早一周
const MIN_WEEK = { year: 2023, week: 39 };

function getWeekCode(d = new Date()) {
  const yearStart = new Date(d.getFullYear(), 0, 1);
  const dayOfYear = Math.floor((d.getTime() - yearStart.getTime()) / 86400000);
  const weekNum = Math.min(52, Math.max(1, Math.floor((dayOfYear + ((yearStart.getDay() + 6) % 7)) / 7)));
  return `${d.getFullYear()}${String(weekNum).padStart(2, '0')}`;
}

// 源站周榜为 ISO 周：周一至周日
function getWeekRange(year: number, week: number) {
  const jan4 = new Date(year, 0, 4);
  const monday = new Date(year, 0, 4 - ((jan4.getDay() + 6) % 7) + (week - 1) * 7);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return { monday, sunday };
}

function formatMonthDay(d: Date) {
  return `${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

function weekRangeText(code: string) {
  const y = Number(code.slice(0, 4));
  const w = Number(code.slice(4));
  const { monday, sunday } = getWeekRange(y, w);
  return `${formatMonthDay(monday)}-${formatMonthDay(sunday)}`;
}

function formatWeek(code: string) {
  if (code.length !== 6) return code;
  return `${code.slice(0, 4)}-W${code.slice(4)} (${weekRangeText(code)})`;
}

function buildWeekOptions() {
  const now = new Date();
  const curYear = now.getFullYear();
  const curWeek = Number(getWeekCode(now).slice(4));
  const options: { value: string; label: string }[] = [{ value: LATEST, label: '最新一周' }];
  for (let y = curYear; y >= MIN_WEEK.year; y--) {
    const max = y === curYear ? curWeek : 52;
    const min = y === MIN_WEEK.year ? MIN_WEEK.week : 1;
    for (let w = max; w >= min; w--) {
      const ww = String(w).padStart(2, '0');
      const code = `${y}${ww}`;
      options.push({ value: code, label: `${y}-W${ww} (${weekRangeText(code)})` });
    }
  }
  return options;
}

export default function Fundex() {
  const setPageCache = useAppStore((s) => s.setPageCache);
  const proxy = useAppStore((s) => s.proxy);
  const navigate = useNavigate();
  const [showProxyReminder, setShowProxyReminder] = useState(false);
  const cache = useAppStore.getState().pageCache[CACHE_KEY];
  const [week, setWeek] = useState<string>(cache?.week ?? LATEST);
  const [lastWeek, setLastWeek] = useState<string>(cache?.lastWeek ?? '');
  const [items, setItems] = useState<FundexItem[]>(cache?.items ?? []);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: 'info' | 'success' | 'error'; msg: string }>(cache?.status ?? { type: 'info', msg: '' });
  const weekOptions = useMemo(buildWeekOptions, []);

  // 数据写入缓存，切换页面后保留
  useEffect(() => {
    setPageCache(CACHE_KEY, { items, status, week, lastWeek });
  }, [items, status, week, lastWeek, setPageCache]);

  async function startFetch() {
    // 未配置代理时提醒用户先配置
    if (!proxy.trim()) { setShowProxyReminder(true); return; }
    const wcd = week === LATEST ? undefined : week;
    setLoading(true);
    setStatus({ type: 'info', msg: '正在抓取韩国数据...' });
    setItems([]);
    try {
      const result = await window.electronAPI.fundexFetch({ wcd });
      if (result.success) {
        setItems(result.items);
        setLastWeek(result.week);
        setStatus(result.count > 0
          ? { type: 'success', msg: `${formatWeek(result.week)} 抓取完成，共 ${result.count} 条` }
          : { type: 'info', msg: `${formatWeek(result.week)} 暂无数据` });
      } else {
        setStatus({ type: 'error', msg: result.error || '抓取失败' });
      }
    } catch (e: any) { setStatus({ type: 'error', msg: e.message }); }
    setLoading(false);
  }

  async function exportData() {
    try {
      const result = await window.electronAPI.fundexExport({ items, week: lastWeek || undefined });
      if (result.success) {
        setStatus({ type: 'success', msg: `导出完成: ${result.filename}` });
        window.electronAPI.openFile(result.filepath);
      }
    } catch (e: any) { setStatus({ type: 'error', msg: e.message }); }
  }

  function clearAll() { setItems([]); setStatus({ type: 'info', msg: '' }); }

  const columns: Column[] = [
    { key: 'rank', header: '排名', width: 60, center: true },
    { key: 'title', header: '名称' },
    { key: 'engTitle', header: '英文名' },
    { key: 'type', header: '类型', center: true, width: 80 },
    { key: 'network', header: '平台' },
    { key: 'date', header: '日期', center: true, width: 100 },
    { key: 'buzzWorthiness', header: '话题度', center: true, width: 80 },
  ];

  return (
    <div>
      <Text size="xl" fw={700} mb="lg">韩国 排行</Text>
      <Group mb="md" wrap="wrap">
        <Select
          data={weekOptions}
          value={week}
          onChange={(v) => v && setWeek(v)}
          searchable
          allowDeselect={false}
          nothingFoundMessage="无匹配周"
          w={210}
          comboboxProps={{ withinPortal: true }}
        />
        <Button leftSection={<IconSearch size={16} />} loading={loading} onClick={startFetch}>抓取数据</Button>
        <Button variant="outline" leftSection={<IconTrash size={16} />} onClick={clearAll} disabled={items.length === 0}>清除数据</Button>
        <Button variant="subtle" leftSection={<IconExternalLink size={16} />} onClick={() => window.electronAPI.openExternal('https://www.fundex.co.kr/')}>访问源站</Button>
      </Group>
      <StatusBar type={status.type} message={status.msg} />
      {items.length > 0 ? (
        <Card withBorder p="md">
          <DataSummary count={items.length} labels={[{ label: '数据源', value: 'Fundex' }, { label: '周', value: formatWeek(lastWeek || week) }]} />
          <Button size="xs" leftSection={<IconDownload size={14} />} onClick={exportData} mb="md">导出 Excel</Button>
          <DataTable columns={columns} data={items} />
        </Card>
      ) : (
        <EmptyState description="选择周次后点击「抓取数据」，可回查 2023-W39 至今" />
      )}
      <ProxyReminder
        opened={showProxyReminder}
        onClose={() => setShowProxyReminder(false)}
        onGoConfig={() => { setShowProxyReminder(false); navigate('/settings'); }}
      />
    </div>
  );
}
