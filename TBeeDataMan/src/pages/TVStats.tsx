import { useState, useEffect } from 'react';
import { Button, Group, Text, TextInput } from '@mantine/core';
import { IconSearch, IconDownload, IconTrash, IconExternalLink } from '@tabler/icons-react';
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

  // 数据写入缓存，切换页面后保留
  useEffect(() => {
    setPageCache(CACHE_KEY, { items, status });
  }, [items, status, setPageCache]);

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

  function clearAll() { setItems([]); setStatus({ type: 'info', msg: '' }); setPage(1); }

  const paginated = items.slice((page - 1) * pageSize, page * pageSize);

  const columns: Column[] = [
    { key: 'rank', header: '排名', width: 60, center: true },
    { key: 'title', header: '剧名' },
    { key: 'network', header: '网络/平台' },
    { key: 'buzzScore', header: '热度分', center: true, width: 80 },
    { key: 'status', header: '状态', center: true, width: 80 },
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
      <ProxyReminder
        opened={showProxyReminder}
        onClose={() => setShowProxyReminder(false)}
        onGoConfig={() => { setShowProxyReminder(false); navigate('/settings'); }}
      />
    </div>
  );
}
