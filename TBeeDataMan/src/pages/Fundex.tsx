import { useState } from 'react';
import { Card, Button, Group, Text } from '@mantine/core';
import { IconSearch, IconDownload, IconTrash, IconExternalLink } from '@tabler/icons-react';
import DataTable, { Column } from '../components/DataTable';
import StatusBar from '../components/StatusBar';
import EmptyState from '../components/EmptyState';
import DataSummary from '../components/DataSummary';
import type { FundexItem } from '../types';

declare global { interface Window { electronAPI: any; } }

export default function Fundex() {
  const [items, setItems] = useState<FundexItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: 'info' | 'success' | 'error'; msg: string }>({ type: 'info', msg: '' });

  async function startFetch() {
    setLoading(true);
    setStatus({ type: 'info', msg: '正在抓取 Fundex 数据...' });
    setItems([]);
    try {
      const result = await window.electronAPI.fundexFetch({});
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
      const result = await window.electronAPI.fundexExport({ items });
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
      <Text size="xl" fw={700} mb="lg">Fundex 排行</Text>
      <Group mb="md" wrap="wrap">
        <Button leftSection={<IconSearch size={16} />} loading={loading} onClick={startFetch}>抓取数据</Button>
        <Button variant="outline" leftSection={<IconTrash size={16} />} onClick={clearAll} disabled={items.length === 0}>清除数据</Button>
        <Button variant="subtle" leftSection={<IconExternalLink size={16} />} onClick={() => window.electronAPI.openExternal('https://www.fundex.co.kr/')}>访问源站</Button>
      </Group>
      <StatusBar type={status.type} message={status.msg} />
      {items.length > 0 ? (
        <Card withBorder p="md">
          <DataSummary count={items.length} labels={[{ label: '数据源', value: 'Fundex' }]} />
          <Button size="xs" leftSection={<IconDownload size={14} />} onClick={exportData} mb="md">导出 Excel</Button>
          <DataTable columns={columns} data={items} />
        </Card>
      ) : (
        <EmptyState />
      )}
    </div>
  );
}
