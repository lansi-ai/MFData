import { useEffect, useState } from 'react';
import { Card, SimpleGrid, Text, Group, Badge } from '@mantine/core';
import { IconCheck, IconDownload, IconClock } from '@tabler/icons-react';
import { useNavigate } from 'react-router-dom';
import type { HistoryRecord } from '../types';

declare global { interface Window { electronAPI: any; } }

export default function Dashboard() {
  const [records, setRecords] = useState<HistoryRecord[]>([]);
  const navigate = useNavigate();

  useEffect(() => { load(); }, []);

  async function load() {
    try { setRecords(await window.electronAPI.getHistory()); } catch {}
  }

  const fetches = records.filter((r) => r.type === 'fetch');
  const exports = records.filter((r) => r.type === 'export');
  const successFetches = fetches.filter((r) => r.status === 'success');
  const lastActivity = records.length > 0 ? formatTime(records[0].time) : '-';

  function formatTime(iso: string) {
    const d = new Date(iso);
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  const sources = [
    { label: 'DailyView 周榜', desc: '台湾网络声量排行', icon: IconCheck, path: '/dailyview' },
    { label: 'TV Stats 排行', desc: '全球电视剧热度', icon: IconDownload, path: '/tvstats' },
    { label: 'Fundex 排行', desc: '韩国内容话题度', icon: IconClock, path: '/fundex' },
    { label: 'AI 推荐数据源', desc: 'DeepSeek 智能推荐', icon: IconDownload, path: '/datasource' },
  ];

  const stats = [
    { label: '成功抓取', value: successFetches.length, color: 'green' as const },
    { label: '成功导出', value: exports.filter((r) => r.status === 'success').length, color: 'blue' as const },
    { label: '总记录', value: records.length, color: 'grape' as const },
    { label: '最近活动', value: lastActivity, color: 'orange' as const },
  ];

  return (
    <div>
      <Text size="xl" fw={700} mb="lg">数据看板</Text>
      <SimpleGrid cols={{ base: 2, sm: 4 }} mb="lg">
        {stats.map((s) => (
          <Card key={s.label} withBorder p="md">
            <Text size="xs" c="dimmed">{s.label}</Text>
            <Text size="xl" fw={700} c={s.color}>{s.value}</Text>
          </Card>
        ))}
      </SimpleGrid>
      <Text size="sm" fw={600} mb="sm">数据源</Text>
      <SimpleGrid cols={{ base: 2, sm: 4 }} mb="lg">
        {sources.map((s) => (
          <Card
            key={s.label}
            withBorder
            padding="md"
            style={{ cursor: 'pointer' }}
            onClick={() => navigate(s.path)}
          >
            <Group gap="xs" mb="xs">
              <s.icon size={20} stroke={1.5} />
              <Text fw={600} size="sm">{s.label}</Text>
            </Group>
            <Text size="xs" c="dimmed">{s.desc}</Text>
          </Card>
        ))}
      </SimpleGrid>
      {records.length > 0 && (
        <>
          <Text size="sm" fw={600} mb="sm">最近记录</Text>
          <div style={{ maxHeight: 200, overflow: 'auto' }}>
            {records.slice(0, 8).map((r) => (
              <Group key={r.id} gap="sm" mb="xs" wrap="nowrap">
                <Badge size="xs" color={r.status === 'success' ? 'green' : 'red'}>{r.status === 'success' ? '成功' : '失败'}</Badge>
                <Text size="xs">{formatTime(r.time)}</Text>
                <Text size="xs">{r.source}</Text>
                <Text size="xs" c="dimmed">{r.count}条</Text>
              </Group>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
