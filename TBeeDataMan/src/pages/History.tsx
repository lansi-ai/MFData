import { useState, useEffect } from 'react';
import { Card, Table, Badge, Text, Loader } from '@mantine/core';
import type { HistoryRecord } from '../types';

declare global { interface Window { electronAPI: any; } }

function formatTime(iso: string) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function History() {
  const [records, setRecords] = useState<HistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    try { setRecords(await window.electronAPI.getHistory()); } catch {}
    setLoading(false);
  }

  if (loading) return <Loader />;

  return (
    <div>
      <Text size="xl" fw={700} mb="lg">抓取记录</Text>
      {records.length === 0 ? (
        <Card withBorder p="xl"><Text c="dimmed" ta="center">暂无记录</Text></Card>
      ) : (
        <Card withBorder p="md">
          <Table striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>类型</Table.Th>
                <Table.Th>时间</Table.Th>
                <Table.Th>数据源</Table.Th>
                <Table.Th>话题/日期</Table.Th>
                <Table.Th>条数</Table.Th>
                <Table.Th>状态</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {records.map((r) => (
                <Table.Tr key={r.id}>
                  <Table.Td>{r.type === 'fetch' ? '抓取' : '导出'}</Table.Td>
                  <Table.Td>{formatTime(r.time)}</Table.Td>
                  <Table.Td>{r.source}</Table.Td>
                  <Table.Td>{r.topicId ? `话题${r.topicId}` : (r.date || '-')}</Table.Td>
                  <Table.Td>{r.count}</Table.Td>
                  <Table.Td>
                    <Badge size="xs" color={r.status === 'success' ? 'green' : 'red'}>
                      {r.status === 'success' ? '成功' : '失败'}
                    </Badge>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
    </div>
  );
}
