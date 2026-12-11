import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Badge, Button, Card, Group, Loader, SegmentedControl, Stack, Text, Title } from '@mantine/core';
import { IconArrowRight } from '@tabler/icons-react';
import XhsCollectionActions from '../components/XhsCollectionActions';
import { followupColor, followupLabel, runColor, runLabel, useXhsResource, xhsNotesPath, xhsTime } from '../utils/xhsWorkbench';
import type { XhsDashboardData, XhsProject } from '../utils/xhsWorkbench';
import './XhsWorkbench.css';

const series = ['var(--mantine-color-blue-6)', 'var(--mantine-color-teal-6)'];

function Trend({ projects, hours, setHours, metric, setMetric }: {
  projects: XhsProject[]; hours: string; setHours: (value: string) => void;
  metric: string; setMetric: (value: string) => void;
}) {
  const navigate = useNavigate();
  const buckets = projects[0]?.trend || [];
  const negativeOnly = metric === 'negative';
  const hasNotes = projects.some((project) => project.trend.some((entry) => entry.count > 0));
  const maximum = Math.max(2, 2 * Math.ceil(Math.max(0, ...projects.flatMap((project) =>
    project.trend.map((entry) => negativeOnly ? entry.negative : entry.count))) / 2));
  return <Card withBorder>
    <Group justify="space-between" mb="sm">
      <Title order={3} size="h5">讨论趋势</Title>
      <SegmentedControl size="xs" aria-label="趋势时段" value={hours} onChange={setHours} data={[
        { label: '24 小时', value: '24' }, { label: '7 天', value: '168' }, { label: '30 天', value: '720' },
      ]} />
    </Group>
    <Group><SegmentedControl size="xs" aria-label="趋势指标" value={metric} onChange={setMetric} data={[
      { label: '总量与负面', value: 'all' }, { label: '只看负面', value: 'negative' },
    ]} /></Group>
    <Group gap="sm" my="sm">
      <Text size="xs" c="dimmed">{negativeOnly ? '负面笔记' : '已入库笔记'}（条）</Text>
      {projects.map((project, index) => <Text size="xs" key={project.name}>
        <span className={'xhs-legend ' + (negativeOnly ? `xhs-red xhs-series-${index % 2}` : '')} style={{ backgroundColor: series[index % 2] }} />
        {project.name}
      </Text>)}
      {!negativeOnly && <Text size="xs"><span className="xhs-legend xhs-red" />红色段为负面</Text>}
    </Group>
    {buckets.length > 0 && hasNotes ? <>
      <div className="xhs-chart" role="group" aria-label="讨论趋势，点击时段查看对应笔记">
        <div className="xhs-ticks" aria-hidden="true"><span>{maximum}</span><span>{maximum / 2}</span><span>0</span></div>
        <div className="xhs-chart-bars" style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}>
          {buckets.map((bucket, index) => <button key={bucket.start} type="button"
            aria-label={`${xhsTime(bucket.start)}至${xhsTime(bucket.end)}，查看笔记`}
            title={projects.map((project) => `${project.name} ${project.trend[index]?.count || 0} 条，负面 ${project.trend[index]?.negative || 0} 条`).join('；')}
            onClick={() => navigate(xhsNotesPath({ since: bucket.start, until: bucket.end, sentiment: negativeOnly ? 'negative' : undefined }))}>
            {projects.map((project, rank) => {
              const entry = project.trend[index];
              const height = (negativeOnly ? entry?.negative : entry?.count) || 0;
              return <span key={project.name} style={{ height: `${height / maximum * 100}%`, backgroundColor: series[rank % 2] }}>
                <i className={`xhs-red xhs-series-${rank % 2}`} style={{ height: height ? `${(entry?.negative || 0) / height * 100}%` : 0 }} />
              </span>;
            })}
          </button>)}
        </div>
        <div className="xhs-chart-axis" style={{ gridTemplateColumns: `repeat(${buckets.length}, minmax(0, 1fr))` }}>
          {buckets.map((bucket) => <span key={bucket.start}>{hours === '24' ? bucket.start.slice(11, 16) : bucket.start.slice(5, 10)}</span>)}
        </div>
      </div>
      <Text size="xs" mt="xs" c="dimmed">点击时段查看对应笔记</Text>
    </> : <Text size="sm" c="dimmed">暂无笔记数据</Text>}
  </Card>;
}

export default function XhsMonitor() {
  const navigate = useNavigate();
  const [hours, setHours] = useState('24');
  const [metric, setMetric] = useState('all');
  const [scope, setScope] = useState<'recent' | 'lifetime'>('recent');
  const { data, error, reload } = useXhsResource<XhsDashboardData>('dashboard', { hours }, 8000);
  const browser = useXhsResource<{ connected: boolean }>('browserStatus', {}, 5000);
  const [envError, setEnvError] = useState('');
  const latest = data?.latest;
  const hasResults = !!data?.last_success || data?.projects.some((project) => project.lifetime.total > 0)
    || latest?.coverage?.some((item) => item.state === 'covered');
  const priority = data?.priority;
  const noteHours = scope === 'recent' ? 24 : undefined;
  const [aiConfigured, setAiConfigured] = useState(false);
  useEffect(() => {
    void window.electronAPI.getConfig().then((cfg: any) => setAiConfigured(!!cfg?.llmApiKey)).catch(() => {});
  }, []);

  async function openCollector() {
    setEnvError('');
    try {
      const result = await window.electronAPI.xhsOpenDebugBrowser();
      if (!result?.success) setEnvError(result?.error || '无法打开采集浏览器');
    } catch (cause) { setEnvError((cause as Error).message); }
  }
  return <Stack className="xhs-page" gap="md">
    <Group justify="space-between" align="end">
      <div><Title order={1} size="h2">小红书舆情看板</Title><Text size="sm" c="dimmed">手动采集 · 项目舆情与处理进度</Text></div>
      <XhsCollectionActions running={data?.running} showSettings />
    </Group>
    <Card withBorder py="xs">
      <Group justify="space-between" wrap="wrap">
        <Group gap="xs">
          <Text size="sm" fw={600}>运行环境</Text>
          <Badge variant="light" color={browser.data?.connected ? 'teal' : 'red'}>
            采集浏览器 {browser.data?.connected ? '已连接' : '未连接'}
          </Badge>
          <Badge variant="light" color={aiConfigured ? 'teal' : 'orange'}>
            AI 复核 {aiConfigured ? '已配置' : '未配置'}
          </Badge>
        </Group>
        <Group gap="xs">
          {!browser.data?.connected && <Button size="compact-sm" variant="light" onClick={openCollector}>打开采集浏览器</Button>}
          {!aiConfigured && <Button size="compact-sm" variant="default" onClick={() => navigate('/settings')}>前往配置</Button>}
          <Button size="compact-sm" variant="subtle" onClick={() => browser.reload()}>重新检测</Button>
        </Group>
      </Group>
      {envError && <Text size="xs" c="red" mt="xs">{envError}</Text>}
    </Card>
    {error && <Alert color="red" title="读取看板失败"><Group justify="space-between">{error}<Button size="xs" variant="light" onClick={reload}>重试</Button></Group></Alert>}
    {!data && !error && <Loader size="sm" />}
    {data && <>
      <Card withBorder py="xs">
        <Group justify="space-between">
          <Group gap="xs">
            <Badge variant="light" color={latest ? runColor[latest.state] : 'gray'}>{latest ? runLabel[latest.state] : '尚未采集'}</Badge>
            <Text size="sm" c="dimmed">{latest?.coverage?.length ? `${latest.coverage.filter((item) => item.state === 'covered').length} / ${latest.coverage.length} 个关键词已覆盖` : null}</Text>
            <Text size="sm" c="dimmed">最近成功 {xhsTime(data.last_success?.finished_at)}</Text>
          </Group>
          <Button size="xs" variant="subtle" rightSection={<IconArrowRight size={14} />}
            onClick={() => navigate(latest ? '/xhs/history/' + latest.id : '/xhs/history')}>{latest ? '查看本轮' : '采集历史'}</Button>
        </Group>
      </Card>
      <div className="xhs-dashboard">
        <Stack gap="sm">
          <Group justify="space-between">
            <Title order={2} size="h5">项目概览</Title>
            <SegmentedControl size="xs" aria-label="项目概览时间范围" value={scope}
              onChange={(value) => setScope(value === 'lifetime' ? 'lifetime' : 'recent')}
              data={[{ label: '近 24 小时', value: 'recent' }, { label: '累计', value: 'lifetime' }]} />
          </Group>
          <div className="xhs-projects">
            {data.projects.map((project) => {
              const stat = project[scope];
              const filters = { project: project.name, hours: noteHours };
              return <Card key={project.name} withBorder>
                <Group justify="space-between" mb="xs">
                  <Text fw={650}>{project.name}</Text>
                  <Button size="compact-xs" variant="subtle" onClick={() => navigate(xhsNotesPath(filters))}>看笔记 →</Button>
                </Group>
                <div className="xhs-metrics">
                  <div><Text fw={700} size="xl">{hasResults ? stat.total : '—'}</Text><Text size="xs" c="dimmed">已入库</Text></div>
                  <button type="button" className="xhs-negative-link" disabled={!hasResults} onClick={() => navigate(xhsNotesPath({ ...filters, sentiment: 'negative' }))}>
                    <Text fw={700} size="xl">{hasResults ? stat.negative : '—'}</Text><Text size="xs">负面笔记 →</Text>
                  </button>
                  <div><Text fw={700} size="xl">{stat.total ? Math.round(stat.negative / stat.total * 100) + '%' : '—'}</Text><Text size="xs" c="dimmed">负面占比</Text></div>
                </div>
                <Button fullWidth size="compact-sm" color="orange" variant="light" mt="sm" justify="space-between" disabled={!hasResults}
                  rightSection={<Text component="span" fw={700}>{hasResults ? stat.unhandled : '—'} →</Text>}
                  onClick={() => navigate(xhsNotesPath({ ...filters, sentiment: 'negative', followup: 'pending' }))}>待处理负面</Button>
              </Card>;
            })}
          </div>
          <Trend projects={data.projects} hours={hours} setHours={setHours} metric={metric} setMetric={setMetric} />
        </Stack>
        <Stack gap="sm" className="xhs-dashboard-aside">
          <Card withBorder className="xhs-review-card">
            <Title order={2} size="h5">待复核</Title><Text fw={750} size="2rem">{data.pending}</Text>
            <Text size="sm" c="dimmed">跨采集批次的未处理候选</Text>
            <Group mt="sm"><Button size="sm" onClick={() => navigate(xhsNotesPath({ tab: 'pending' }))}>打开复核队列</Button></Group>
          </Card>
          <Card withBorder>
            <Group justify="space-between" mb="xs"><Title order={2} size="h5">优先关注</Title>
              {priority && <Badge variant="light" color={followupColor[priority.followup]}>{followupLabel[priority.followup]}</Badge>}</Group>
            {priority ? <>
              <Text size="xs" c="dimmed">{(priority.projects || []).join('、')} · {xhsTime(priority.publish_at)}</Text>
              <Text size="sm" fw={600}>{priority.title}</Text>
              <Button size="compact-sm" variant="subtle" mt="xs" onClick={() => navigate(xhsNotesPath({ note: priority.id }))}>查看笔记 →</Button>
            </> : <Text size="sm" c="dimmed">暂无需要跟进的负面笔记。</Text>}
          </Card>
        </Stack>
      </div>
    </>}
  </Stack>;
}
