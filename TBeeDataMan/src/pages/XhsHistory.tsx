import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Badge, Button, Card, Group, Loader, Modal, Pagination, Progress, Select, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { IconArrowLeft } from '@tabler/icons-react';
import XhsCollectionActions from '../components/XhsCollectionActions';
import { runColor, runLabel, useXhsResource, xhs, xhsNotesPath, xhsTime } from '../utils/xhsWorkbench';
import type { XhsCoverage, XhsDashboardData, XhsPage, XhsRun } from '../utils/xhsWorkbench';
import './XhsWorkbench.css';

function RunBadge({ run }: { run: XhsRun }) {
  const status = run.state === 'finished' && !run.coverage?.length ? '已完成' : runLabel[run.state];
  return <Badge variant="light" color={runColor[run.state]}>{status || run.state}</Badge>;
}

type LogEntry = {
  kind: 'ingested' | 'ignored' | 'duplicate' | 'time' | 'relevance' | 'error' | 'other';
  title: string; note_id?: string; url?: string; reason: string; at?: string;
  term?: string; project?: string; publish_at?: string;
};

function timeOf(value?: string): string {
  if (!value) return '';
  return String(value).slice(0, 16).replace('T', ' ');
}

function publishFromReason(reason: string): string {
  const match = reason.match(/发布时间\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/);
  return match ? `${match[1]} ${match[2]}` : '';
}

function shortReason(entry: LogEntry): string {
  switch (entry.kind) {
    case 'ingested': return '';
    case 'duplicate': return '已存在，去重跳过';
    case 'time': {
      if (entry.reason.includes('早于')) return '早于采集范围';
      if (entry.reason.includes('晚于')) return '晚于采集范围';
      return '超出采集范围';
    }
    case 'relevance':
      return entry.reason.includes('排除词') ? '命中排除词' : '未命中项目关键词';
    case 'ignored': return '人工忽略';
    case 'error': return entry.reason.slice(0, 60);
    default: return entry.reason.slice(0, 60);
  }
}

function normalizeLogs(run?: XhsRun): LogEntry[] {
  const raw: any[] = [
    ...(run?.errors || []).map((message) => ({ kind: 'error', reason: message })),
    ...(run?.warnings || []),
  ];
  return raw.map((item) => {
    if (typeof item === 'string') {
      const match = item.match(/^跳过\s+(\S+)\s+(.+?)：([\s\S]*)$/);
      if (match) {
        const reason = match[3];
        return {
          kind: reason.includes('超出范围') ? 'time' : reason.includes('关键词') || reason.includes('排除词') ? 'relevance' : 'other',
          note_id: match[1], title: match[2], reason,
          url: `https://www.xiaohongshu.com/explore/${match[1]}`,
        };
      }
      return { kind: 'other', title: '', reason: item };
    }
    const reason = String(item.reason || '');
    const kind = item.kind === 'ingested' ? 'ingested'
      : item.kind === 'ignored' ? 'ignored'
        : item.kind === 'duplicate' ? 'duplicate'
          : item.kind === 'time' || reason.includes('超出范围') ? 'time'
        : item.kind === 'relevance' || reason.includes('关键词') || reason.includes('排除词') ? 'relevance'
          : item.kind === 'error' ? 'error' : 'other';
    const noteId = String(item.note_id || '');
    return {
      kind: kind as LogEntry['kind'], title: String(item.title || ''), note_id: noteId,
      url: String(item.url || (noteId ? `https://www.xiaohongshu.com/explore/${noteId}` : '')),
      reason, at: item.at, term: item.term, project: item.project,
      publish_at: String(item.publish_at || publishFromReason(reason)),
    };
  });
}

const logLabels: Record<LogEntry['kind'], string> = {
  ingested: '已入库', ignored: '已忽略', duplicate: '去重跳过', time: '时间范围外', relevance: '相关性不符', error: '采集失败', other: '其他',
};

function readable(value: string): string {
  return value.replace(/(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})/g, '$1 $2');
}

function CollectionLogs({ run, coverage }: { run: XhsRun; coverage?: XhsCoverage }) {
  const [page, setPage] = useState(1);
  const [kindFilter, setKindFilter] = useState('');
  const pageSize = 20;
  useEffect(() => { setPage(1); setKindFilter(''); }, [coverage?.term, coverage?.project]);
  let logs = normalizeLogs(run);
  if (coverage) {
    const raw: any[] = run.warnings || [];
    const hasTerm = raw.some((item) => typeof item === 'object' && item?.term);
    logs = logs.filter((entry: any) => hasTerm
      ? entry.term === coverage.term && entry.project === coverage.project
      : true);
  }
  if (!logs.length) return <Text size="sm" c="dimmed">该关键词没有入库或忽略记录。</Text>;
  const kinds = (Object.keys(logLabels) as LogEntry['kind'][]).filter((kind) => logs.some((entry) => entry.kind === kind));
  if (kindFilter) logs = logs.filter((entry) => entry.kind === kindFilter);
  const totalPages = Math.ceil(logs.length / pageSize);
  const current = Math.min(page, totalPages);
  const visible = logs.slice((current - 1) * pageSize, current * pageSize);
  return <Stack gap="xs">
    <Group justify="space-between">
      <Select size="xs" aria-label="日志分类" placeholder="全部分类" clearable
        value={kindFilter || null} onChange={(value) => { setKindFilter(value || ''); setPage(1); }}
        data={kinds.map((kind) => ({ value: kind, label: logLabels[kind] }))}
        w={180} />
      <Text size="xs" c="dimmed">共 {logs.length} 条</Text>
    </Group>
    <Table.ScrollContainer minWidth={620}>
      <Table withTableBorder withColumnBorders horizontalSpacing="sm" verticalSpacing="xs">
        <Table.Thead>
          <Table.Tr>
            <Table.Th style={{ width: 90 }}>笔记 ID</Table.Th>
            <Table.Th>标题</Table.Th>
            <Table.Th style={{ width: 150 }}>发布时间</Table.Th>
            <Table.Th style={{ width: 220 }}>结果</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {visible.map((entry, index) => {
            const brief = shortReason(entry);
            return <Table.Tr key={`${entry.note_id || index}-${index}`}>
              <Table.Td>
                {entry.note_id && entry.url
                  ? <Button variant="subtle" size="compact-xs" p={0} style={{ whiteSpace: 'nowrap' }}
                      title={`打开原帖：${entry.title || entry.note_id}`}
                      onClick={() => window.electronAPI.xhsOpenNote(entry.url!)}>
                      {entry.note_id.slice(0, 6)}
                    </Button>
                  : <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>—</Text>}
              </Table.Td>
              <Table.Td>
                <Text size="sm" lineClamp={1} title={entry.title}>{entry.title || '（无标题）'}</Text>
              </Table.Td>
              <Table.Td>
                <Text size="sm" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
                  {entry.publish_at ? timeOf(entry.publish_at) : '—'}
                </Text>
              </Table.Td>
              <Table.Td>
                <Group gap={6} wrap="nowrap">
                  <Badge size="xs" variant="light" color={entry.kind === 'ingested' ? 'teal' : 'gray'}>
                    {logLabels[entry.kind]}
                  </Badge>
                  {brief && <Text size="xs" c="dark" style={{ whiteSpace: 'nowrap' }}>{brief}</Text>}
                </Group>
              </Table.Td>
            </Table.Tr>;
          })}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
    {totalPages > 1 && <Group justify="flex-end">
      <Pagination size="sm" value={current} total={totalPages} onChange={setPage} />
    </Group>}
  </Stack>;
}

function candidateCount(run?: XhsRun) {
  if (!run || run.state === 'running') return '—';
  return run.new_candidates || (run.state === 'finished' ? 0 : '—');
}

function RunDetail({ runId }: { runId: string }) {
  const navigate = useNavigate();
  const { data: run, error, reload } = useXhsResource<XhsRun>('run', { runId }, 1800);
  const [retrying, setRetrying] = useState(false);
  const [failure, setFailure] = useState('');
  const [activeCoverage, setActiveCoverage] = useState<XhsCoverage | null>(null);
  const items = run?.coverage || [];
  const covered = items.filter((item) => item.state === 'covered').length;
  const running = run?.state === 'running';
  const eligible = items.some((item) => item.state !== 'covered');
  const stats = [
    { label: '关键词已覆盖', value: items.length ? `${covered} / ${items.length}` : '—' },
    { label: '新候选', value: candidateCount(run) },
    { label: '本轮待复核', value: run?.pending ?? '—' },
    { label: '入库', value: run?.ingested ?? '—' },
    { label: '排除', value: run?.excluded ?? '—' },
  ];
  async function retry() {
    setRetrying(true); setFailure('');
    try {
      const result = await xhs<{ id: string }>('retry', { runId });
      navigate('/xhs/history/' + result.id);
    } catch (cause) {
      setFailure((cause as Error).message);
    } finally {
      setRetrying(false);
    }
  }
  return <Stack className="xhs-page">
    <Group gap="xs"><Button variant="subtle" size="compact-sm" leftSection={<IconArrowLeft size={14} />}
      onClick={() => navigate('/xhs/history')}>采集历史</Button>
      {run?.retry_of && <Button variant="subtle" size="compact-sm" onClick={() => navigate('/xhs/history/' + run.retry_of)}>查看原批次</Button>}
    </Group>
    <Group justify="space-between">
      <div><Title order={1} size="h2">{run?.range || '采集任务'}</Title>
        {run && <Text size="sm" c="dimmed">{xhsTime(run.since)} 至 {xhsTime(run.until)} · {run.id.slice(0, 8)}
          {run.retry_of ? ' · 重试任务' : ''}</Text>}</div>
      {eligible && !running && <Button loading={retrying} onClick={retry}>重试未覆盖范围</Button>}
    </Group>
    {(error || failure) && <Alert color="red"><Group justify="space-between">{error || failure}
      {error && <Button size="xs" variant="light" onClick={reload}>刷新</Button>}</Group></Alert>}
    {!run && !error && <Loader size="sm" />}
    {run && <>
      <Card withBorder><Stack gap="sm">
        <Group justify="space-between"><Title order={2} size="h5">采集结果</Title><RunBadge run={run} /></Group>
        {running && <><Text size="sm" c="dimmed">{run.target || (run.phase === 'analyzing' ? '正在分析候选' : '正在准备采集')}</Text>
          <Progress animated value={100 * (run.collected || 0) / (run.total || 1)} /></>}
        <SimpleGrid cols={3}>
          {stats.map((stat) => <Card key={stat.label} bg="var(--mantine-color-default-hover)" p="xs">
            <Text fw={700} size="xl">{stat.value}</Text><Text size="xs" c="dimmed">{stat.label}</Text></Card>)}
        </SimpleGrid>
        <Group justify="space-between">
          {run.state === 'finished' && !run.new_candidates
            ? <Text size="sm" c="dimmed">本轮范围已确认，无新候选。</Text>
            : <Text size="sm" c="dimmed">{eligible && !running ? '未覆盖的关键词保留原断点。' : ''}</Text>}
          {!!run.pending && <Button size="sm" onClick={() => navigate(xhsNotesPath({ tab: 'pending', runId }))}>复核本轮候选</Button>}
        </Group>
      </Stack></Card>
      <Card withBorder><Title order={2} size="h5" mb="xs">关键词覆盖</Title>
        {items.length ? <Table.ScrollContainer minWidth={550}><Table>
          <Table.Thead><Table.Tr><Table.Th>项目 / 关键词</Table.Th><Table.Th>采集范围</Table.Th><Table.Th>覆盖结果</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>{items.map((item) => <Table.Tr key={`${item.project}-${item.term}`}
            style={{ cursor: 'pointer' }} onClick={() => setActiveCoverage(item)}>
            <Table.Td><Text fw={600} size="sm">{item.term}</Text><Text c="dimmed" size="xs">{item.project}</Text></Table.Td>
            <Table.Td><Text size="sm">{xhsTime(item.since)} 至 {xhsTime(item.until)}</Text>
              <Text c="dimmed" size="xs">增量断点 {xhsTime(item.checkpoint || item.previous)}</Text></Table.Td>
            <Table.Td>
              <Group gap="xs" wrap="nowrap">
                <Badge variant="light" color={item.state === 'covered' ? 'teal' : item.state === 'pending' ? 'blue' : 'orange'}>
                  {item.state === 'covered' ? '已覆盖' : item.state === 'pending' ? '待确认' : item.state === 'gap' ? '覆盖不足' : '失败'}
                </Badge>
                <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
                  采集 {item.total ?? 0} · 入库 {item.ingested ?? 0} · 忽略 {item.ignored ?? 0}
                  （时间外 {item.ignored_time ?? 0} · 相关性 {item.ignored_relevance ?? 0} · 人工 {item.ignored_manual ?? 0} · 去重 {item.duplicates ?? 0}）
                </Text>
              </Group>
              {item.reason && <Text size="xs" c="dimmed">{item.reason}</Text>}
            </Table.Td>
          </Table.Tr>)}</Table.Tbody>
        </Table></Table.ScrollContainer> : <Text size="sm" c="dimmed">此批次无关键词覆盖记录。</Text>}
        <Text size="xs" c="dimmed" mt="sm">点击上方关键词行，查看该关键词的入库与忽略明细。</Text>
        <Modal opened={!!activeCoverage} onClose={() => setActiveCoverage(null)} centered size={1400}
          styles={{ content: { width: '92vw', maxWidth: 1400 } }}
          title={<Stack gap={4}>
            <Group gap="xs">
              <Text>{activeCoverage?.project} · {activeCoverage?.term}</Text>
              <Badge variant="light" color="teal">入库 {activeCoverage?.ingested ?? 0}</Badge>
              <Badge variant="light" color="gray">忽略 {activeCoverage?.ignored ?? 0}</Badge>
            </Group>
            {activeCoverage && <Text size="xs" c="dimmed">
              采集范围 {xhsTime(activeCoverage.since)} ~ {xhsTime(activeCoverage.until)} · 共采集 {activeCoverage.total ?? 0} 条
            </Text>}
          </Stack>}>
          {activeCoverage && run && <CollectionLogs run={run} coverage={activeCoverage} />}
        </Modal>
      </Card>
    </>}
  </Stack>;
}

function HistoryList() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const limit = 20;
  const { data, error, reload } = useXhsResource<XhsPage<XhsRun>>('history', { limit, offset: (page - 1) * limit }, 8000);
  const dashboard = useXhsResource<XhsDashboardData>('dashboard', { hours: 24 }, 8000);
  return <Stack className="xhs-page">
    <Group justify="space-between" align="end"><div><Title order={1} size="h2">采集历史</Title>
      <Text size="sm" c="dimmed">查看每轮采集的候选数、覆盖范围和失败原因</Text></div>
      <XhsCollectionActions running={dashboard.data?.running} showSettings /></Group>
    {error && <Alert color="red"><Group justify="space-between">{error}<Button size="xs" variant="light" onClick={reload}>刷新</Button></Group></Alert>}
    {!data && !error && <Loader size="sm" />}
    {data && <Card withBorder>
      <Group justify="space-between" mb="sm"><Title order={2} size="h5">采集记录</Title><Text size="sm" c="dimmed">{data.total} 轮</Text></Group>
      {data.items.map((run) => <Group key={run.id} justify="space-between" py="sm" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
        <div><Group gap="xs"><Text fw={650}>{run.range || '采集任务'} · {xhsTime(run.started_at)}</Text><RunBadge run={run} /></Group>
          <Text size="xs" c="dimmed">
            {xhsTime(run.since)} 至 {xhsTime(run.until)} · 新候选 {candidateCount(run)} 条 · 入库 {run.ingested ?? 0} 条 · 排除 {run.excluded ?? 0} 条
          </Text></div>
        <Button variant="subtle" size="xs" onClick={() => navigate('/xhs/history/' + run.id)}>查看详情 →</Button>
      </Group>)}
      {!data.items.length && <Text size="sm" c="dimmed">暂无采集记录。</Text>}
      {data.total > limit && <Pagination mt="sm" value={page} total={Math.ceil(data.total / limit)} onChange={setPage} />}
    </Card>}
  </Stack>;
}

export default function XhsHistory() {
  const { runId } = useParams();
  return runId ? <RunDetail key={runId} runId={runId} /> : <HistoryList />;
}
