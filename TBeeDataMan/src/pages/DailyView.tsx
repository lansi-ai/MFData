import { useState, useEffect } from 'react';
import { Card, Button, Group, Select, Text, TextInput } from '@mantine/core';
import { IconSearch, IconDownload, IconTrash, IconPrinter, IconExternalLink } from '@tabler/icons-react';
import DataTable, { Column } from '../components/DataTable';
import PaginationBar from '../components/PaginationBar';
import StatusBar from '../components/StatusBar';
import EmptyState from '../components/EmptyState';
import DataSummary from '../components/DataSummary';
import ProxyReminder from '../components/ProxyReminder';
import { useAppStore } from '../store/appStore';
import { useNavigate } from 'react-router-dom';
import type { DailyViewItem } from '../types';

declare global { interface Window { electronAPI: any; } }

const CACHE_KEY = 'dailyview';

export default function DailyView() {
  const setPageCache = useAppStore((s) => s.setPageCache);
  const proxy = useAppStore((s) => s.proxy);
  const navigate = useNavigate();
  const [showProxyReminder, setShowProxyReminder] = useState(false);
  const [topics, setTopics] = useState<{ value: string; label: string }[]>([]);
  const [topicId, setTopicId] = useState('47');
  const [range, setRange] = useState('7');
  const [items, setItems] = useState<DailyViewItem[]>(() => useAppStore.getState().pageCache[CACHE_KEY]?.items ?? []);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: 'info' | 'success' | 'error'; msg: string }>(() => useAppStore.getState().pageCache[CACHE_KEY]?.status ?? { type: 'info', msg: '' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // 数据写入缓存，切换页面后保留
  useEffect(() => {
    setPageCache(CACHE_KEY, { items, status });
  }, [items, status, setPageCache]);

  useEffect(() => { loadTopics(); }, []);

  async function loadTopics() {
    try {
      const list = await window.electronAPI.getTopics();
      setTopics(list.map((t: any) => ({ value: t.id, label: t.name })));
    } catch {}
  }

  async function startFetch() {
    // 未配置代理时提醒用户先配置
    if (!proxy.trim()) { setShowProxyReminder(true); return; }
    setLoading(true);
    setStatus({ type: 'info', msg: '正在抓取台湾数据...' });
    setItems([]);
    setPage(1);
    try {
      const handler = window.electronAPI.onFetchProgress((data: any) => {
        setItems(data.items || []);
        setStatus({ type: 'info', msg: `已抓取 ${data.runningTotal} 条 (第${data.page}页)` });
      });
      const result = await window.electronAPI.fetch({ topicId, range });
      window.electronAPI.offFetchProgress(handler);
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
      const result = await window.electronAPI.exportExcel({ items, topicId, range });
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
    { key: 'title', header: '名称' },
    { key: 'volume', header: '网路口碑', center: true },
    { key: 'positive', header: '正面', center: true, width: 60 },
    { key: 'neutral', header: '中立', center: true, width: 60 },
    { key: 'negative', header: '负面', center: true, width: 60 },
    { key: 'keywords', header: '热门关键字' },
  ];

  return (
    <div>
      <Text size="xl" fw={700} mb="lg">台湾 周榜</Text>
      <Group mb="md" wrap="wrap">
        <Select data={topics} value={topicId} onChange={(v) => setTopicId(v || '47')} placeholder="选择话题" w={200} searchable />
        <Select data={[{ value: '7', label: '本周' }, { value: '30', label: '本月' }, { value: '1', label: '今日' }]} value={range} onChange={(v) => setRange(v || '7')} w={100} />
        <Button leftSection={<IconSearch size={16} />} loading={loading} onClick={startFetch}>抓取数据</Button>
        <Button variant="outline" leftSection={<IconTrash size={16} />} onClick={clearAll} disabled={items.length === 0}>清除数据</Button>
        <Button variant="subtle" leftSection={<IconExternalLink size={16} />} onClick={() => window.electronAPI.openExternal('https://dailyview.tw/')}>访问源站</Button>
      </Group>
      <StatusBar type={status.type} message={status.msg} />
      {items.length > 0 ? (
        <Card withBorder p="md">
          <DataSummary count={items.length} labels={[{ label: '数据源', value: 'DailyView' }, { label: '话题', value: topics.find(t => t.value === topicId)?.label || topicId }]} />
          <Group mb="md">
            <Button size="xs" leftSection={<IconDownload size={14} />} onClick={exportData}>导出 Excel</Button>
            <Button size="xs" variant="outline" leftSection={<IconPrinter size={14} />} onClick={() => window.print()}>打印预览</Button>
          </Group>
          <DataTable columns={columns} data={paginated} />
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
