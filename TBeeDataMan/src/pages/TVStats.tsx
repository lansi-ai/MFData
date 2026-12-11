import { useState, useEffect } from 'react';
import { Button, Group, Text, TextInput, Modal, Stack } from '@mantine/core';
import { IconSearch, IconDownload, IconTrash, IconExternalLink, IconCalendarMonth } from '@tabler/icons-react';
import DataTable, { Column } from '../components/DataTable';
import PaginationBar from '../components/PaginationBar';
import StatusBar from '../components/StatusBar';
import EmptyState from '../components/EmptyState';
import DataSummary from '../components/DataSummary';
import ProxyReminder from '../components/ProxyReminder';
import { useAppStore } from '../store/appStore';
import { useNavigate } from 'react-router-dom';
import type { TVStatsItem } from '../types';

declare global { interface Window { electronAPI: any; } }

function getYesterdayStr() {
  const d = new Date(); d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

const CACHE_KEY = 'tvstats';

export default function TVStats() {
  const setPageCache = useAppStore((s) => s.setPageCache);
  const proxy = useAppStore((s) => s.proxy);
  const navigate = useNavigate();
  const [showProxyReminder, setShowProxyReminder] = useState(false);
  const [date, setDate] = useState(getYesterdayStr());
  const [items, setItems] = useState<TVStatsItem[]>(() => useAppStore.getState().pageCache[CACHE_KEY]?.items ?? []);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: 'info' | 'success' | 'error'; msg: string }>(() => useAppStore.getState().pageCache[CACHE_KEY]?.status ?? { type: 'info', msg: '' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // 按月抓取
  const [monthOpen, setMonthOpen] = useState(false);
  const [month, setMonth] = useState(() => {
    const d = new Date(); d.setMonth(d.getMonth() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [monthLoading, setMonthLoading] = useState(false);
  const [monthMsg, setMonthMsg] = useState('');
  const [monthResult, setMonthResult] = useState<any>(null);

  // 数据写入缓存，切换页面后保留
  useEffect(() => {
    setPageCache(CACHE_KEY, { items, status });
  }, [items, status, setPageCache]);

  // 源站触发 Cloudflare 人机验证时，提示用户在弹出的浏览器窗口完成验证
  useEffect(() => {
    if (!window.electronAPI?.onFetchProgress) return;
    const handler = window.electronAPI.onFetchProgress((data: any) => {
      if (data?.source === 'tvstats' && data?.stage === 'verify' && data?.message) {
        setStatus({ type: 'info', msg: data.message });
      }
      if (data?.source === 'tvstats-month' && data?.message) {
        setMonthMsg(data.message);
      }
    });
    return () => window.electronAPI.offFetchProgress(handler);
  }, []);

  async function startFetch() {
    if (!date) return;
    // 未配置代理时提醒用户先配置
    if (!proxy.trim()) { setShowProxyReminder(true); return; }
    setLoading(true);
    setStatus({ type: 'info', msg: '正在抓取欧美数据...' });
    setItems([]); setPage(1);
    try {
      const result = await window.electronAPI.tvFetch({ date });
      if (result.success) {
        setItems(result.items);
        setStatus({ type: 'success', msg: `抓取完成，共 ${result.count} 条` });
      } else {
        setStatus({ type: 'error', msg: result.error || '抓取失败' });
      }
    } catch (e: any) { setStatus({ type: 'error', msg: e.message }); }
    setLoading(false);
  }

  async function exportData() {
    try {
      const result = await window.electronAPI.tvExport({ items, date });
      if (result.success) {
        setStatus({ type: 'success', msg: `导出完成: ${result.filename}` });
        window.electronAPI.openFile(result.filepath);
      }
    } catch (e: any) { setStatus({ type: 'error', msg: e.message }); }
  }

  async function startMonthFetch() {
    if (!proxy.trim()) { setShowProxyReminder(true); return; }
    setMonthLoading(true);
    setMonthResult(null);
    setMonthMsg('准备中…');
    try {
      const result = await window.electronAPI.tvFetchMonth({ month });
      if (result.success) {
        setMonthResult(result);
        const okDays = result.days.filter((d: any) => d.ok).length;
        setMonthMsg(`完成：${okDays}/${result.days.length} 天，共 ${result.total} 条`);
      } else {
        setMonthMsg(result.error || '抓取失败');
      }
    } catch (e: any) { setMonthMsg(e.message); }
    setMonthLoading(false);
  }

  async function exportMonth() {
    if (!monthResult) return;
    try {
      const result = await window.electronAPI.tvExportMonth({ month: monthResult.month, days: monthResult.days });
      if (result.success) {
        setMonthMsg(`导出完成: ${result.filename}`);
        window.electronAPI.openFile(result.filepath);
      } else {
        setMonthMsg(result.error || '导出失败');
      }
    } catch (e: any) { setMonthMsg(e.message); }
  }

  function clearAll() { setItems([]); setStatus({ type: 'info', msg: '' }); setPage(1); }

  const paginated = items.slice((page - 1) * pageSize, page * pageSize);

  const columns: Column[] = [
    { key: 'rank', header: '排名', width: 60, center: true },
    { key: 'title', header: '剧名' },
    { key: 'network', header: '网络/平台' },
    { key: 'buzzScore', header: '热度分', center: true, width: 80 },
    { key: 'status', header: '状态/备注', center: true, width: 170 },
  ];

  return (
    <div>
      {/* ========== Page Title — 三层文字对比度：标题纯白高亮 ========== */}
      <Text size="xl" fw={600} mb="xl" className="t-primary">
        欧美 排行
      </Text>

      {/* ========== Action Bar — 玻璃操作栏：宽松间距 ========== */}
      <div className="action-bar" style={{ padding: '16px 20px', marginBottom: 24 }}>
        <Group wrap="wrap" gap="md">
          <TextInput
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            w={180}
            styles={{ input: { fontSize: 14 } }}
          />
          <Button
            leftSection={<IconSearch size={16} />}
            loading={loading}
            onClick={startFetch}
            color="accent"
          >
            抓取数据
          </Button>
          <Button
            variant="default"
            leftSection={<IconCalendarMonth size={16} />}
            onClick={() => setMonthOpen(true)}
          >
            按月抓取
          </Button>
          <Button
            variant="default"
            leftSection={<IconTrash size={16} />}
            onClick={clearAll}
            disabled={items.length === 0}
          >
            清除数据
          </Button>
          <Button
            variant="subtle"
            leftSection={<IconExternalLink size={16} />}
            onClick={() => window.electronAPI.openExternal('https://televisionstats.com/')}
          >
            访问源站
          </Button>
        </Group>
      </div>

      <StatusBar type={status.type} message={status.msg} />

      {/* ========== Data Table Card — 数据卡片玻璃 ========== */}
      {items.length > 0 ? (
        <div className="data-card" style={{ padding: '20px 24px' }}>
          <DataSummary count={items.length} labels={[{ label: '数据源', value: 'TV Stats' }, { label: '日期', value: date }]} />

          {/* 导出按钮：宽松间距 */}
          <Button
            size="xs"
            variant="light"
            leftSection={<IconDownload size={14} />}
            onClick={exportData}
            mb="lg"
            color="accent"
          >
            导出 Excel
          </Button>

          <DataTable columns={columns} data={paginated} />

          <PaginationBar
            page={page}
            total={items.length}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(s) => { setPageSize(s); setPage(1); }}
          />
        </div>
      ) : (
        <EmptyState
          title="暂无数据"
          description="选择日期后点击「抓取数据」按钮开始获取欧美排行"
        />
      )}
      <Modal
        opened={monthOpen}
        onClose={() => { if (!monthLoading) setMonthOpen(false); }}
        title="按月抓取（欧美）"
        centered
        closeOnClickOutside={!monthLoading}
        closeOnEscape={!monthLoading}
      >
        <Stack gap="md">
          <TextInput
            type="month"
            label="月份"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            disabled={monthLoading}
            w={200}
          />
          {monthMsg && <StatusBar type={monthResult ? 'success' : 'info'} message={monthMsg} />}
          <Group justify="flex-end">
            {monthResult && (
              <Button variant="light" leftSection={<IconDownload size={14} />} onClick={exportMonth}>
                导出 Excel
              </Button>
            )}
            <Button leftSection={<IconSearch size={16} />} loading={monthLoading} onClick={startMonthFetch} color="accent">
              开始抓取
            </Button>
          </Group>
          <Text size="xs" c="dimmed">
            逐日抓取整月数据，导出文件包含「汇总」及每天的工作表（表名为日期）。
          </Text>
        </Stack>
      </Modal>

      <ProxyReminder
        opened={showProxyReminder}
        onClose={() => setShowProxyReminder(false)}
        onGoConfig={() => { setShowProxyReminder(false); navigate('/settings'); }}
      />
    </div>
  );
}
