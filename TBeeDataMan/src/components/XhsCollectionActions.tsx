import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Group, Modal, Select, Stack, Switch, Table, Text, TextInput } from '@mantine/core';
import { IconPlayerPlay, IconPlayerStop } from '@tabler/icons-react';
import { xhs } from '../utils/xhsWorkbench';

export default function XhsCollectionActions({ running = false, showSettings = false }: { running?: boolean; showSettings?: boolean }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'incremental' | 'backfill' | null>(null);
  const [range, setRange] = useState('7');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [sort, setSort] = useState('time_descending');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [stopNote, setStopNote] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [keywords, setKeywords] = useState<{ word: string; enabled: boolean; trusted: boolean; project?: string; last_collected?: string }[]>([]);
  const [draft, setDraft] = useState('');
  const [settingsError, setSettingsError] = useState('');
  const backfill = mode === 'backfill';

  function open(next: 'incremental' | 'backfill') {
    setError('');
    setMode(next);
  }

  async function collect() {
    if (busy || !mode) return;
    setError('');
    if (backfill && range === 'custom' && (!start || !end || start > end)) {
      setError('请选择有效的开始日期和结束日期。');
      return;
    }
    setBusy(true);
    try {
      const result = await xhs<{ id: string }>('collect', {
        mode, days: backfill && range !== 'custom' ? Number(range) : undefined,
        start_date: backfill && range === 'custom' ? start : undefined,
        end_date: backfill && range === 'custom' ? end : undefined,
        sort,
      });
      setMode(null);
      navigate('/xhs/history/' + result.id);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    if (stopping) return;
    setStopping(true); setStopNote('');
    try {
      const result = await xhs<{ stopped?: boolean }>('stop');
      setStopNote(result?.stopped
        ? '已请求停止，任务正在收尾；已采集内容和断点会保留。'
        : '当前没有正在运行的采集任务，或任务已经结束。');
    } catch (failure) {
      setStopNote((failure as Error).message);
    } finally {
      setStopping(false);
    }
  }

  async function openBrowser() {
    try {
      const result = await window.electronAPI.xhsOpenDebugBrowser();
      if (!result?.success) setError(result?.error || '无法打开采集浏览器。');
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  async function openSettings() {
    setSettingsError(''); setDraft('');
    try {
      const result = await xhs<{ items?: { word: string; enabled: boolean; trusted: boolean; project?: string; last_collected?: string }[] }>('keywords');
      setKeywords(result?.items || []);
      setSettingsOpen(true);
    } catch (failure) {
      setSettingsError((failure as Error).message);
    }
  }

  function addKeyword() {
    const word = draft.trim();
    if (!word || keywords.some((item) => item.word === word)) return;
    const existing = keywords.find((item) => item.project && word.includes(item.project));
    const project = existing?.project
      || (word.includes('鹅创营') ? '鹅创营' : word.includes('空间站') ? '未来信号空间站' : word.split(/\s+/)[0]);
    setKeywords([...keywords, { word, enabled: true, trusted: true, project }]);
    setDraft('');
  }

  async function saveKeywords() {
    if (busy) return;
    setBusy(true); setSettingsError('');
    try {
      await xhs('saveKeywords', { items: keywords });
      setSettingsOpen(false);
    } catch (failure) {
      setSettingsError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Stack gap={4}>
      <Group gap="xs">
        {showSettings && <Button variant="default" disabled={running} onClick={openSettings}>采集关键词</Button>}
        <Button variant="default" disabled={running} onClick={() => open('backfill')}>补采集</Button>
        <Button leftSection={<IconPlayerPlay size={16} />} disabled={running} onClick={() => open('incremental')}>手动采集</Button>
        {running && <Button color="red" variant="light" leftSection={<IconPlayerStop size={16} />}
          loading={stopping} onClick={stop}>停止采集</Button>}
      </Group>
      {stopNote && <Text size="xs" c="dimmed">{stopNote}</Text>}
    </Stack>
    <Modal opened={mode !== null} onClose={() => !busy && setMode(null)} title={backfill ? '补采集' : '手动采集'} centered>
      <Stack gap="sm">
        <Text size="sm">按各项目的关键词，从新到旧检查笔记发布时间。</Text>
        <Group grow>
          <Select label="排序" description="采集时按小红书的筛选条件搜索" value={sort} allowDeselect={false}
            onChange={(value) => setSort(value || 'time_descending')} data={[
              { value: 'time_descending', label: '最新' }, { value: 'general', label: '综合' },
              { value: 'popularity_descending', label: '最多点赞' },
              { value: 'comment_descending', label: '最多评论' },
              { value: 'collect_descending', label: '最多收藏' },
            ]} />
        </Group>
        {backfill ? <>
          <Select label="补采范围" value={range} allowDeselect={false} onChange={(value) => setRange(value || '7')} data={[
            { value: '7', label: '最近 7 天' }, { value: '30', label: '最近 30 天' }, { value: 'custom', label: '自定义日期' },
          ]} />
          {range === 'custom' && <Group grow>
            <TextInput label="开始日期" type="date" value={start} onChange={(event) => setStart(event.currentTarget.value)} />
            <TextInput label="结束日期" type="date" value={end} onChange={(event) => setEnd(event.currentTarget.value)} />
          </Group>}
          <Text size="sm" c="dimmed">补采指定时间范围，现有增量断点继续保留。</Text>
        </> : <Text size="sm" c="dimmed">已有断点的关键词重叠回查 1 小时，按笔记 ID 去重。首次默认采最近 24 小时。</Text>}
        {error && <Alert color="red">{error}</Alert>}
        <Group justify="space-between">
          <Button variant="subtle" disabled={busy} onClick={openBrowser}>打开采集浏览器</Button>
          <Button loading={busy} onClick={collect}>{backfill ? '开始补采' : '开始采集'}</Button>
        </Group>
      </Stack>
    </Modal>
    <Modal opened={settingsOpen} onClose={() => !busy && setSettingsOpen(false)} title="采集关键词" centered size="xl" styles={{ content: { minHeight: 520 } }}>
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          「可信任」= 搜索结果直接入库；「需核对」= 标题命中关键词的直接入库，未命中的进入待复核。
          关闭「启用」即停用该关键词。重叠回查 1 小时并按笔记 ID 去重。保存后下次采集生效。
        </Text>
        {keywords.length === 0 ? <Text size="sm" c="dimmed">暂无关键词，请在下方添加。</Text> : (
          <Table withTableBorder withColumnBorders verticalSpacing="xs" horizontalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>关键词</Table.Th>
                <Table.Th style={{ width: 90 }}>可信任</Table.Th>
                <Table.Th style={{ width: 80 }}>启用</Table.Th>
                <Table.Th style={{ width: 130 }}>上次采到</Table.Th>
                <Table.Th style={{ width: 60 }}>操作</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {Object.entries(keywords.reduce<Record<string, typeof keywords>>((groups, item) => {
                const project = item.project || item.word.split(/\s+/)[0];
                (groups[project] ||= []).push(item);
                return groups;
              }, {})).flatMap(([project, items]) => [
                <Table.Tr key={`group-${project}`}>
                  <Table.Td colSpan={5} bg="var(--mantine-color-default)">
                    <Text size="sm" fw={700}>{project}</Text>
                  </Table.Td>
                </Table.Tr>,
                ...items.map((item) => (
                  <Table.Tr key={item.word}>
                    <Table.Td>
                      <Text size="sm" pl="md" c={item.enabled ? undefined : 'dimmed'} td={item.enabled ? undefined : 'line-through'}>
                        {item.word === project ? '（主词）' : item.word.replace(project, '').trim()}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Switch
                        size="sm"
                        checked={item.trusted}
                        aria-label={`${item.word} 是否可信任`}
                        onChange={(event) => setKeywords(keywords.map((row) =>
                          row.word === item.word ? { ...row, trusted: event.currentTarget.checked } : row))}
                      />
                    </Table.Td>
                    <Table.Td>
                      <Switch
                        size="sm"
                        checked={item.enabled}
                        aria-label={`${item.word} 是否启用`}
                        onChange={(event) => setKeywords(keywords.map((row) =>
                          row.word === item.word ? { ...row, enabled: event.currentTarget.checked } : row))}
                      />
                    </Table.Td>
                    <Table.Td>
                      <Text size="xs" c="dimmed">{item.last_collected ? item.last_collected.slice(0, 16).replace('T', ' ') : '未采集'}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Button variant="subtle" color="red" size="compact-xs"
                        onClick={() => setKeywords(keywords.filter((row) => row.word !== item.word))}>删除</Button>
                    </Table.Td>
                  </Table.Tr>
                )),
              ])}
            </Table.Tbody>
          </Table>
        )}
        <Group gap="xs" align="end">
          <TextInput flex={1} label="新增关键词" value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') addKeyword(); }} />
          <Button variant="default" onClick={addKeyword}>添加</Button>
        </Group>
        {settingsError && <Alert color="red">{settingsError}</Alert>}
        <Group justify="end"><Button loading={busy} onClick={saveKeywords}>保存</Button></Group>
      </Stack>
    </Modal>
  </>;
}
