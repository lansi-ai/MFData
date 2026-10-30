import { useState, useEffect } from 'react';
import { Card, Button, Group, Text } from '@mantine/core';
import { IconSearch, IconDownload, IconTrash, IconExternalLink } from '@tabler/icons-react';
import DataTable, { Column } from '../components/DataTable';
import PaginationBar from '../components/PaginationBar';
import StatusBar from '../components/StatusBar';
import EmptyState from '../components/EmptyState';
import DataSummary from '../components/DataSummary';
import ProxyReminder from '../components/ProxyReminder';
import { useAppStore } from '../store/appStore';
import { useNavigate } from 'react-router-dom';
import type { AchikochiItem } from '../types';

declare global { interface Window { electronAPI: any; } }

const CACHE_KEY = 'achikochi';

export default function Achikochi() {
  const setPageCache = useAppStore((s) => s.setPageCache);
  const proxy = useAppStore((s) => s.proxy);
  const navigate = useNavigate();
  const [showProxyReminder, setShowProxyReminder] = useState(false);
  const [items, setItems] = useState<AchikochiItem[]>(() => useAppStore.getState().pageCache[CACHE_KEY]?.items ?? []);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: 'info' | 'success' | 'error'; msg: string }>(() => useAppStore.getState().pageCache[CACHE_KEY]?.status ?? { type: 'info', msg: '' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // 数据写入缓存，切换页面后保留
  useEffect(() => {
    setPageCache(CACHE_KEY, { items, status });
  }, [items, status, setPageCache]);

  async function startFetch() {
    // 未配置代理时提醒用户先配置
    if (!proxy.trim()) { setShowProxyReminder(true); return; }
    setLoading(true);
    setStatus({ type: 'info', msg: '正在抓取日本数据...' });
    setItems([]); setPage(1);
    try {
      const result = await window.electronAPI.achikochiFetch({});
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
      const result = await window.electronAPI.achikochiExport({ items });
      if (result.success) {
        setStatus({ type: 'success', msg: `导出完成: ${result.filename}` });
        window.electronAPI.openFile(result.filepath);
      }
    } catch (e: any) { setStatus({ type: 'error', msg: e.message }); }
  }

  function clearAll() { setItems([]); setStatus({ type: 'info', msg: '' }); setPage(1); }

  const paginated = items.slice((page - 1) * pageSize, page * pageSize);

  const columns: Column[] = [
    { key: 'rank', header: '排名', width: 60, center: true },
    { key: 'title', header: '节目名' },
    { key: 'points', header: '点数', center: true, width: 80 },
    { key: 'actors', header: '最新回出演者' },
    { key: 'latestEpisode', header: '最新回' },
  ];

  return (
    <div>
      <Text size="xl" fw={700} mb="lg">日本 排行</Text>
      <Group mb="md" wrap="wrap">
        <Button leftSection={<IconSearch size={16} />} loading={loading} onClick={startFetch}>抓取数据</Button>
        <Button variant="outline" leftSection={<IconTrash size={16} />} onClick={clearAll} disabled={items.length === 0}>清除数据</Button>
        <Button variant="subtle" leftSection={<IconExternalLink size={16} />} onClick={() => window.electronAPI.openExternal('https://achikochi-data.com/tver_weekly_ranking_view_count_point_ranking_drama/')}>访问源站</Button>
      </Group>
      <StatusBar type={status.type} message={status.msg} />
      {items.length > 0 ? (
        <Card withBorder p="md">
          <DataSummary count={items.length} labels={[{ label: '数据源', value: 'Achikochi' }]} />
          <Button size="xs" leftSection={<IconDownload size={14} />} onClick={exportData} mb="md">导出 Excel</Button>
          <DataTable columns={columns} data={paginated} maxHeight={430} />
          <PaginationBar page={page} total={items.length} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={(s) => { setPageSize(s); setPage(1); }} />
        </Card>
      ) : (
        <EmptyState />
      )}
      <ProxyReminder
        opened={showProxyReminder}
        onClose={() => setShowProxyReminder(false)}
        onGoConfig={() => { setShowProxyReminder(false); navigate('/settings'); }}
      />
    </div>
  );
}
