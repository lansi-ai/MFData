import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert, Avatar, Badge, Button, Card, Checkbox, Group, Image, Loader, Modal, Pagination, Progress, SegmentedControl, Select, Stack, Text, TextInput, Title,
} from '@mantine/core';
import { IconExternalLink, IconRefresh } from '@tabler/icons-react';
import {
  followupColor, followupLabel, sentimentColor, sentimentLabel, useXhsResource, xhs, xhsNotesPath, xhsPublishedTime, xhsTime,
} from '../utils/xhsWorkbench';
import type { Followup, XhsAiJob, XhsAiResultItem, XhsAiReview, XhsComment, XhsDashboardData, XhsNote, XhsPage, XhsRun } from '../utils/xhsWorkbench';
import './XhsWorkbench.css';

const pageSize = 30;
const tabOptions = [{ value: 'pending', label: '待复核' }, { value: 'kept', label: '已入库' }, { value: 'noise', label: '已忽略' }];
const timeOptions = [{ value: '', label: '全部时间' }, { value: '24', label: '近 24 小时' },
  { value: '168', label: '近 7 天' }, { value: '720', label: '近 30 天' }];
const choices = (labels: Record<string, string>, all: string) =>
  [{ value: '', label: all }, ...Object.entries(labels).map(([value, label]) => ({ value, label }))];
type Verdict = 'kept' | 'noise';
const reviewKey = (note: XhsNote) => `${note.run_id || ''}-${note.review_kind || ''}-${note.id}`;

const aiResult = (note: XhsNote) => note.ai_review || note.guidance?.ai_review;
const confirmedLabel = (note: XhsNote) => aiResult(note)?.sentiment || note.sentiment || 'neutral';
const emotionChoices = Object.entries(sentimentLabel).map(([value, label]) => ({ value, label }));

function submitReview(note: Pick<XhsNote, 'id' | 'run_id' | 'review_kind'>, verdict: Verdict, sentiment?: string) {
  return xhs('decide', { id: note.id, runId: note.run_id, kind: note.review_kind, verdict, sentiment });
}

function AiBadge({ review }: { review?: XhsAiReview }) {
  if (!review) return null;
  return <Badge variant="light" color={review.state === 'finished' ? 'violet' : review.state === 'partial' ? 'orange' : 'red'}>
    {review.state === 'finished' ? 'AI 已复核' : review.state === 'partial' ? 'AI 部分复核' : 'AI 复核未完成'}
  </Badge>;
}

function AiReport({ review }: { review: XhsAiReview }) {
  return <Card withBorder p="sm"><Stack gap="xs">
    <Group gap="xs">
      <AiBadge review={review} />
      {review.confirmed_sentiment && <Badge variant="light" color="teal">人工已确认</Badge>}
      <Text size="xs" c="dimmed">{xhsTime(review.at)}</Text>
    </Group>
    {review.recommendation && <Text size="sm">项目相关性：{review.recommendation === 'keep' ? '相关' : review.recommendation === 'noise' ? '不相关' : '待核实'}。{review.reason}</Text>}
    {review.sentiment && <Group gap="xs">
      <Text size="xs" c="dimmed">原情绪</Text><Sentiment value={review.previous_sentiment} />
      <Text size="xs" c="dimmed">AI 建议</Text><Sentiment value={review.sentiment} />
      {review.confirmed_sentiment && <><Text size="xs" c="dimmed">人工确认</Text><Sentiment value={review.confirmed_sentiment} /></>}
    </Group>}
    {review.sentiment_reason && <Text size="sm">情绪依据：{review.sentiment_reason}</Text>}
    {review.body_evidence && <Text size="xs" c="dimmed">文字证据：{review.body_evidence}</Text>}
    {!!review.image_evidence?.length && review.image_evidence.map((item, index) =>
      <Text key={index} size="xs" c="dimmed">图片 {item.image}：{item.text}</Text>)}
    <Text size="xs" c="dimmed">
      {review.original ? '已同步原帖图文' : '未取得原帖'} · 图片 {review.images} 张 · {
        review.comments_synced ? `已同步评论 ${review.comments}${review.comment_total ? ' / '+review.comment_total : ''} 条（本次最多 ${review.comment_limit} 条）` : '评论未同步'
      }
    </Text>
    {review.warnings.map((warning, index) => <Text key={index} size="xs" c="orange">{warning}</Text>)}
  </Stack></Card>;
}

function NoteImages({ urls = [] }: { urls?: string[] }) {
  const [activeIndex, setActiveIndex] = useState(-1);
  if (!urls.length) return null;
  const hasPreview = activeIndex >= 0 && activeIndex < urls.length;
  return <div>
    <Text size="sm" fw={650} mb={4}>原帖图片 · {urls.length} 张（点击查看大图）</Text>
    <Group gap="xs">{urls.map((url, index) => (
      <div key={url} style={{ cursor: 'zoom-in' }} onClick={() => setActiveIndex(index)} title={`查看原帖图片 ${index + 1}`}>
        <Image src={url} alt={`原帖图片 ${index + 1}`}
          w={82} h={82} radius="sm" fit="cover" loading="lazy" />
      </div>
    ))}</Group>
    <Modal opened={hasPreview} onClose={() => setActiveIndex(-1)} centered size="xl" padding="lg"
      title={<Group gap="xs">
        <Text>原帖图片 {hasPreview ? `${activeIndex + 1} / ${urls.length}` : ''}</Text>
        <Button size="compact-xs" variant="subtle" disabled={activeIndex <= 0}
          onClick={() => setActiveIndex((index) => index - 1)}>上一张</Button>
        <Button size="compact-xs" variant="subtle" disabled={activeIndex >= urls.length - 1}
          onClick={() => setActiveIndex((index) => index + 1)}>下一张</Button>
      </Group>}>
      {hasPreview && <Image src={urls[activeIndex]} alt="原帖图片" fit="contain" mah="75vh" />}
    </Modal>
  </div>;
}

function AiJobProgress({ job, onResults }: { job: XhsAiJob; onResults?: () => void }) {
  if (job.state === 'idle') return null;
  const count = (value: string) => job.items?.filter((item) => item.state === value).length || 0;
  return <Card withBorder p="sm"><Stack gap="xs">
    <Group justify="space-between">
      <Text size="sm" fw={650}>AI 复核{job.state === 'running' ? '进行中' : job.state === 'failed' ? '已中断' : '已结束'}</Text>
      <Group gap="xs">
        <Text size="sm" aria-live="polite">{job.done} / {job.total} 条</Text>
        {onResults && <Button size="compact-sm" color="violet" variant="light" onClick={onResults}>查看复核结果</Button>}
      </Group>
    </Group>
    <Progress aria-label="AI 复核进度" value={job.total ? job.done / job.total * 100 : 0} animated={job.state === 'running'} color="violet" />
    {job.state === 'running' && job.current && <Text size="xs" c="dimmed">{job.phase} · {job.current.title}</Text>}
    {job.state !== 'running' && <Text size="xs" c="dimmed">
      已复核 {count('finished')} 条 · 部分复核 {count('partial')} 条 · 未完成 {count('failed')} 条
    </Text>}
    {job.error && <Text size="xs" c="red">{job.error}</Text>}
    {job.state !== 'running' && job.items?.some((item) => item.reason) && <details>
      <summary>查看未完整复核的笔记</summary>
      {job.items.filter((item) => item.reason).map((item) => <Text key={item.id} size="xs" c="dimmed">{item.title}：{item.reason}</Text>)}
    </details>}
  </Stack></Card>;
}

function AiResultsDialog({ id, onClose, onApplied }: { id: string; onClose: () => void; onApplied: () => void }) {
  const results = useXhsResource<XhsPage<XhsAiResultItem>>('aiReviewResults', { id });
  const [decisions, setDecisions] = useState<Record<number, Verdict | ''>>({});
  const [labels, setLabels] = useState<Record<number, string>>({});
  const [completed, setCompleted] = useState<Set<number>>(new Set());
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const rows = (results.data?.items || []).filter((note) => !completed.has(note.id));
  const chosen = rows.filter((note) => decisions[note.id]);
  const kept = chosen.filter((note) => decisions[note.id] === 'kept').length;
  const labelFor = (note: XhsAiResultItem) => labels[note.id] || note.ai_review?.sentiment || note.sentiment || 'neutral';

  function fillFromAi() {
    const nextDecisions: Record<number, Verdict | ''> = {};
    const nextLabels: Record<number, string> = {};
    for (const note of rows) {
      const recommendation = note.ai_review?.recommendation;
      nextDecisions[note.id] = recommendation === 'keep' ? 'kept' : recommendation === 'noise' ? 'noise' : '';
      nextLabels[note.id] = labelFor(note);
    }
    setDecisions(nextDecisions);
    setLabels(nextLabels);
  }

  async function apply() {
    if (busy || !chosen.length) return;
    setBusy(true);
    const successes: number[] = [];
    const failures: Record<number, string> = {};
    try {
      for (const note of chosen) {
        const verdict = decisions[note.id];
        if (!verdict) continue;
        try {
          await submitReview(note, verdict, verdict === 'kept' ? labelFor(note) : undefined);
          successes.push(note.id);
        } catch (error) {
          failures[note.id] = (error as Error).message;
        }
      }
      setCompleted((previous) => new Set([...previous, ...successes]));
      setErrors(failures);
      if (successes.length) onApplied();
    } finally {
      setBusy(false);
    }
  }

  return <Modal opened onClose={() => !busy && onClose()} title="AI 复核结果确认" centered size="xl" closeOnClickOutside={false}>
    <Stack gap="sm">
      <Text size="sm" c="dimmed">逐条选择保留或忽略。暂不处理的笔记会留在待复核队列。</Text>
      {results.data && results.data.total > results.data.items.length &&
        <Text size="xs" c="dimmed">本次显示最近 {results.data.items.length} 条，共 {results.data.total} 条待确认。</Text>}
      {results.error && <Alert color="red">{results.error}<Button size="compact-xs" ml="xs" variant="subtle" onClick={results.reload}>重试</Button></Alert>}
      {!results.data && !results.error && <Loader size="sm" />}
      {completed.size > 0 && <Alert color="teal" role="status">已提交 {completed.size} 条。</Alert>}
      {results.data && !rows.length && <Text size="sm" c="dimmed">本轮没有需要确认的笔记。</Text>}
      {rows.map((note) => <Card withBorder key={note.id}>
        <Stack gap="xs">
          <Group justify="space-between" align="start">
            <div><Text fw={650}>{note.title || '无标题'}</Text><Text size="xs" c="dimmed">{note.keyword}</Text></div>
            <Group gap="xs">
              <AiBadge review={note.ai_review} />
              {note.ai_review?.recommendation && <Badge variant="outline">{
                note.ai_review.recommendation === 'keep' ? 'AI 建议保留' :
                  note.ai_review.recommendation === 'noise' ? 'AI 建议忽略' : 'AI 建议核实'
              }</Badge>}
            </Group>
          </Group>
          {note.outcome && <Text size="xs" c="orange">{note.outcome}</Text>}
          {note.ai_review?.reason && <Text size="sm">{note.ai_review.reason}</Text>}
          {note.ai_review && <details open={rows.length === 1 ? true : undefined}>
            <summary>查看复核依据</summary>
            <AiReport review={note.ai_review} />
          </details>}
          {errors[note.id] && <Alert color="red">{errors[note.id]}</Alert>}
          <Group align="end" justify="space-between">
            <SegmentedControl size="xs" aria-label={`${note.title || '无标题笔记'}的处理决定`}
              disabled={busy} value={decisions[note.id] || ''}
              onChange={(value) => setDecisions((previous) => ({ ...previous, [note.id]: value as Verdict | '' }))}
              data={[{ label: '暂不处理', value: '' }, { label: '保留', value: 'kept' }, { label: '忽略', value: 'noise' }]} />
            <Select size="xs" label="确认情绪" aria-label={`${note.title || '无标题笔记'}的确认情绪`}
              value={labelFor(note)} data={emotionChoices} allowDeselect={false}
              disabled={busy || decisions[note.id] === 'noise'}
              onChange={(value) => { if (value) setLabels((previous) => ({ ...previous, [note.id]: value })); }} />
            <OriginalLink url={note.url} />
          </Group>
        </Stack>
      </Card>)}
      <Group justify="space-between" pos="sticky" bottom={0} bg="var(--mantine-color-body)" py="xs" style={{ zIndex: 1 }}>
        <Text size="sm" c="dimmed" aria-live="polite">保留 {kept} 条 · 忽略 {chosen.length - kept} 条 · 暂不处理 {rows.length - chosen.length} 条</Text>
        <Group gap="xs">
          <Button variant="default" disabled={busy} onClick={onClose}>关闭</Button>
          <Button variant="light" color="violet" disabled={busy || !rows.length} onClick={fillFromAi}>一键按 AI 建议填充</Button>
          <Button loading={busy} disabled={!chosen.length} onClick={apply}>提交人工确认</Button>
        </Group>
      </Group>
    </Stack>
  </Modal>;
}

function Sentiment({ value }: { value?: string }) {
  return <Badge variant="light" color={sentimentColor[value || '']}>{sentimentLabel[value || ''] || '待核实'}</Badge>;
}
function FollowupBadge({ value }: { value: Followup }) {
  return <Badge variant="light" color={followupColor[value]}>{followupLabel[value]}</Badge>;
}

function NoteTimes({ note }: { note: XhsNote }) {
  return <>
    <Text size="xs" c="dimmed">发布时间 {xhsPublishedTime(note)}</Text>
    <Text size="xs" c="dimmed">采集时间 {xhsTime(note.collected_at)}</Text>
  </>;
}

function OriginalLink({ url }: { url?: string }) {
  return url ? <Button variant="light" size="xs" leftSection={<IconExternalLink size={14} />}
    onClick={() => window.electronAPI.xhsOpenNote(url)}>打开原帖</Button> : null;
}

function CommentRow({ comment, onUse }: { comment: XhsComment; onUse?: () => void }) {
  const posted = Number(comment.publish_at);
  const date = posted ? new Date(posted < 1e12 ? posted * 1000 : posted) : null;
  return <Stack gap={4} className={comment.parent_id ? 'xhs-comment-reply' : undefined}>
    <Group gap="xs">
      <Text fw={650} size="sm">{comment.author || '匿名作者'}</Text>
      {comment.official && <Badge size="xs" variant="light">官方账号</Badge>}
      {date && !Number.isNaN(date.getTime()) && <Text size="xs" c="dimmed">{date.toLocaleString('zh-CN')}</Text>}
    </Group>
    <Text size="sm" className="xhs-wrap">{comment.content}</Text>
    {onUse && <Button variant="light" size="compact-sm" style={{ alignSelf: 'start' }} onClick={onUse}>记为已回复</Button>}
  </Stack>;
}

function NoteDetail({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const { data: note, error: loadError, reload } = useXhsResource<XhsNote>('detail', { id }, 2200);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [manageBusy, setManageBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sentiment, setSentiment] = useState(note?.sentiment || 'neutral');
  const syncing = note?.comment_sync?.state === 'running' && note.comment_sync.post_ids.includes(id);
  const syncErrors = note?.comment_sync?.post_ids.includes(id) ? note.comment_sync.errors : [];
  const events = note?.followup_events || [];
  const evidence = [...events].reverse().find((event) => event.evidence)?.evidence;
  const comments = note?.comments_preview || [];
  const ids = new Set(comments.map((comment) => comment.id).filter(Boolean));
  const topLevel = comments.filter((comment) => !comment.parent_id || !ids.has(comment.parent_id));

  useEffect(() => { setSentiment(note?.sentiment || 'neutral'); }, [note?.sentiment]);

  async function saveSentiment() {
    if (manageBusy || !note) return;
    setManageBusy(true); setError('');
    try {
      await xhs('updateSentiment', { id, sentiment });
      reload(); onChanged();
    } catch (failure) { setError((failure as Error).message); }
    finally { setManageBusy(false); }
  }

  async function deleteNote() {
    if (manageBusy) return;
    setManageBusy(true); setError('');
    try {
      await xhs('deletePost', { id });
      setConfirmDelete(false);
      onClose(); onChanged();
    } catch (failure) { setError((failure as Error).message); }
    finally { setManageBusy(false); }
  }

  async function apply(operation: 'followup' | 'comments', payload: Record<string, unknown> = {}) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await xhs(operation, { id, ...payload });
      reload();
      onChanged();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Modal opened onClose={onClose} title="笔记详情" centered size="lg">
    <Stack gap="sm">
      {(loadError || error) && <Alert color="red">{loadError || error}</Alert>}
      {!note && !loadError && <Loader size="sm" />}
      {note && <>
        <Group justify="space-between" align="start">
          <Group gap="xs"><Avatar color="blue" radius="xl">{note.author?.slice(0, 1) || '笔'}</Avatar><div>
            <Group gap="xs"><Text fw={650}>{note.author || '未知作者'}</Text>{note.official && <Badge variant="light">官方账号</Badge>}
              <Sentiment value={note.sentiment} /></Group>
            <Group gap="xs">
              <Text size="xs" c="dimmed">{(note.projects || []).join('、')}</Text>
              <NoteTimes note={note} />
            </Group>
          </div></Group>
          <OriginalLink url={note.url} />
        </Group>
        <Title order={3} size="h5">{note.title || '无标题'}</Title>
        <Card withBorder p="sm">
          <Stack gap="xs">
            <Text fw={650} size="sm">笔记管理</Text>
            <Group align="end" gap="xs">
              <Select size="xs" label="情感标签" data={emotionChoices} value={sentiment}
                allowDeselect={false} disabled={manageBusy}
                onChange={(value) => { if (value) setSentiment(value); }} />
              <Button size="xs" variant="light" loading={manageBusy}
                disabled={sentiment === note.sentiment} onClick={saveSentiment}>保存情感</Button>
              <Button size="xs" variant="light" color="red" disabled={manageBusy}
                onClick={() => setConfirmDelete(true)}>删除笔记</Button>
            </Group>
            <Text size="xs" c="dimmed">修改情感或删除后，看板统计会同步更新。</Text>
          </Stack>
        </Card>
        <Card withBorder p="sm"><Text fw={650} size="sm">笔记原文</Text><Text size="sm" className="xhs-wrap" style={{ whiteSpace: 'pre-wrap' }}>{note.content || '暂无正文'}</Text></Card>
        <NoteImages urls={note.image_urls} />
        {note.ai_review && <AiReport review={note.ai_review} />}
        {note.sentiment === 'negative' && <Card withBorder p="sm">
          <Stack gap="xs">
            <Group justify="space-between"><Group gap="xs"><Text fw={650}>处理状态</Text><FollowupBadge value={note.followup} /></Group>
              {note.followup === 'replied' && <Button size="xs" loading={busy} onClick={() => apply('followup', { status: 'resolved' })}>标为已解决</Button>}
              {note.followup === 'resolved' && <Button size="xs" variant="default" loading={busy} onClick={() => apply('followup', { status: 'pending' })}>重新打开</Button>}
            </Group>
            {evidence ? <div><Text fw={650} size="sm">{note.followup === 'pending' ? '上次回复凭证' : '回复凭证'}</Text>
              <Text size="xs" c="dimmed">{evidence.official || evidence.author}</Text><Text size="sm">{evidence.content}</Text>
            </div> : <Text size="sm" c="dimmed">在小红书回复后，同步评论并选择官方回复作为凭证。</Text>}
            {events.map((event, index) => <Text key={index} size="xs" c="dimmed">{xhsTime(event.at)} · {event.status === 'pending' ? '重新打开' : followupLabel[event.status]}</Text>)}
          </Stack>
        </Card>}
        <Card withBorder p="sm" className="xhs-wrap">
          <Stack gap="sm">
            <Group justify="space-between"><Title order={3} size="h5">评论区</Title>
              <Button variant="default" size="xs" loading={busy || syncing} onClick={() => apply('comments')}>
                {note.comments_synced_at ? '重新同步' : '同步评论'}
              </Button>
            </Group>
            {syncErrors?.length ? <Alert color="orange">{syncErrors.join('；')}</Alert> : null}
            <Text size="xs" c="dimmed">{note.comments_synced_at
              ? `已同步 ${note.comments_synced_count ?? comments.length} 条（含楼中楼） · ${xhsTime(note.comments_synced_at)}`
              : `笔记显示 ${note.comments || 0} 条评论 · 尚未同步`}</Text>
            {topLevel.map((comment, index) => {
              const renderComment = (row: XhsComment, key: string | number) => <CommentRow key={key} comment={row}
                onUse={row.official && row.id && note.sentiment === 'negative' && note.followup === 'pending'
                  ? () => apply('followup', { status: 'replied', comment_id: row.id }) : undefined} />;
              return <Card key={comment.id || index} withBorder p="xs"><Stack gap="xs">
                {renderComment(comment, comment.id || index)}
                {comment.id && comments.filter((reply) => reply.parent_id === comment.id).map((reply) => renderComment(reply, reply.id))}
              </Stack></Card>;
            })}
          </Stack>
        </Card>
      </>}
    </Stack>
    </Modal>
    <Modal opened={confirmDelete} onClose={() => !manageBusy && setConfirmDelete(false)} title="删除笔记" centered>
      <Stack gap="sm">
        <Text size="sm">确定从正式笔记库删除这条笔记吗？关联的处理状态和复核记录会保留，但笔记不可恢复。</Text>
        {error && <Alert color="red">{error}</Alert>}
        <Group justify="end">
          <Button variant="default" disabled={manageBusy} onClick={() => setConfirmDelete(false)}>取消</Button>
          <Button color="red" loading={manageBusy} onClick={deleteNote}>确认删除</Button>
        </Group>
      </Stack>
    </Modal>
  </>;
}

export default function XhsNotes() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'kept';
  const kept = tab === 'kept';
  const project = params.get('project') || '';
  const sentiment = params.get('sentiment') || '';
  const hours = params.get('hours') || '';
  const since = params.get('since') || '';
  const until = params.get('until') || '';
  const official = params.get('official') === 'true';
  const runId = params.get('runId') || '';
  const followup = params.get('followup') || '';
  const contentStatus = params.get('content') || '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const detail = Number(params.get('note')) || 0;
  const [candidateSeed, setCandidate] = useState<XhsNote>();
  const [manualSentiment, setManualSentiment] = useState('');
  const [aiError, setAiError] = useState('');
  const [startingAi, setStartingAi] = useState(false);
  const [aiResultsId, setAiResultsId] = useState('');
  const lastOpenedAiResults = useRef(sessionStorage.getItem('xhs-ai-results-last-opened') || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [selection, setSelection] = useState<{ scope: string; keys: Set<string> }>();
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmIgnore, setConfirmIgnore] = useState(false);
  const [confirmKeep, setConfirmKeep] = useState(false);
  const [bulkLabels, setBulkLabels] = useState<Record<string, string>>({});
  const [bulkResult, setBulkResult] = useState<{
    scope: string; verdict?: Verdict; kind?: 'content'; succeeded: number; failed: { key: string; title: string; reason: string }[];
  }>();
  const [importing, setImporting] = useState(false);
  const [url, setUrl] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const dashboard = useXhsResource<XhsDashboardData>('dashboard', { hours: 24 });
  const history = useXhsResource<XhsPage<XhsRun>>('history', { limit: 100 });
  const aiJob = useXhsResource<XhsAiJob>('aiReviewStatus', {}, tab === 'pending' ? 1500 : 0);
  const result = useXhsResource<XhsPage<XhsNote>>(kept ? 'notes' : 'review', kept ? {
    project, sentiment, followup, hours: hours ? Number(hours) : 0, since: since || undefined,
    until: until || undefined, official, q: debouncedSearch, content_status: contentStatus || undefined,
    limit: pageSize, offset: (page - 1) * pageSize,
  } : {
    project, run_id: runId, verdict: tab, content_status: contentStatus || undefined,
    limit: pageSize, offset: (page - 1) * pageSize,
  });
  const rows = result.data?.items || [];
  const candidate = candidateSeed && (rows.find((row) => reviewKey(row) === reviewKey(candidateSeed)) || candidateSeed);
  const candidateIndex = candidate ? rows.findIndex((row) => reviewKey(row) === reviewKey(candidate)) : -1;
  const candidateAi = candidate && aiResult(candidate);
  const activeAi = aiJob.data?.state === 'running';
  const job = aiJob.data;
  const readyAiResultsId = job && (job.state === 'finished' || job.state === 'failed') && (job.pending || 0) > 0
    ? job.id : undefined;
  const isInAiBatch = (note: XhsNote) => activeAi && note.review_kind === 'candidate' &&
    aiJob.data?.candidate_ids?.includes(note.id) && !aiJob.data?.items?.some((item) => item.id === note.id);
  const reloadNotes = result.reload;
  const selectionScope = JSON.stringify([tab, project, runId, page]);
  const canSelect = tab === 'pending';
  const selected = canSelect && selection?.scope === selectionScope ? selection.keys : undefined;
  const picked = rows.filter((item) => selected?.has(reviewKey(item)));
  const pickedCandidates = picked.filter((item) => item.review_kind === 'candidate');
  const pickedInAi = picked.some(isInAiBatch);
  const allSelected = rows.length > 0 && picked.length === rows.length;
  const outcome = canSelect && bulkResult?.scope === selectionScope ? bulkResult : undefined;

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (aiJob.data?.done) reloadNotes();
  }, [aiJob.data?.id, aiJob.data?.done, reloadNotes]);

  useEffect(() => {
    if (!canSelect || !readyAiResultsId || lastOpenedAiResults.current === readyAiResultsId ||
      busy || bulkBusy || confirmIgnore || confirmKeep || importing || detail) return;
    lastOpenedAiResults.current = readyAiResultsId;
    sessionStorage.setItem('xhs-ai-results-last-opened', readyAiResultsId);
    setCandidate(undefined);
    setAiResultsId(readyAiResultsId);
  }, [canSelect, readyAiResultsId, busy, bulkBusy, confirmIgnore, confirmKeep, importing, detail]);

  function filter(values: Record<string, string>, resetPage = true) {
    const next = new URLSearchParams(params);
    if (['tab', 'project', 'runId', 'page', 'content'].some((key) => key in values)) {
      setSelection(undefined);
      setConfirmIgnore(false);
      setConfirmKeep(false);
    }
    Object.entries(values).forEach(([key, value]) => value ? next.set(key, value) : next.delete(key));
    if (resetPage) next.delete('page');
    setParams(next);
  }

  function selectOne(item: XhsNote, checked: boolean) {
    const keys = new Set(selected);
    if (checked) keys.add(reviewKey(item));
    else keys.delete(reviewKey(item));
    setSelection({ scope: selectionScope, keys });
  }

  async function decide(verdict: Verdict) {
    if (!candidate || busy || startingAi || isInAiBatch(candidate)) return;
    setBusy(true); setError('');
    try {
      await submitReview(candidate, verdict, verdict === 'kept' && candidate.review_kind === 'candidate'
        ? manualSentiment || confirmedLabel(candidate) : undefined);
      selectOne(candidate, false);
      setCandidate(undefined);
      if (rows.length === 1 && page > 1) filter({ page: String(page - 1) }, false);
      result.reload();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function decideSelected(verdict: Verdict, labels: Record<string, string> = {}) {
    if (!canSelect || bulkBusy || startingAi || pickedInAi || !picked.length) return;
    setBulkBusy(true);
    setConfirmIgnore(false);
    setConfirmKeep(false);
    setBulkResult(undefined);
    const failed: NonNullable<typeof bulkResult>['failed'] = [];
    try {
      for (const note of picked) {
        try {
          await submitReview(note, verdict, verdict === 'kept' ? labels[reviewKey(note)] : undefined);
        } catch (failure) {
          failed.push({ key: reviewKey(note), title: note.title || '无标题', reason: (failure as Error).message });
        }
      }
      const succeeded = picked.length - failed.length;
      const previousPages = (page - 1) * pageSize;
      const nextPage = page > 1 && !failed.length && (result.data?.total ?? 0) - succeeded <= previousPages
        ? page - 1 : page;
      const scope = JSON.stringify([tab, project, runId, nextPage]);
      setSelection({ scope, keys: new Set(failed.map((item) => item.key)) });
      setBulkResult({ scope, verdict, succeeded, failed });
      if (nextPage !== page) filter({ page: String(nextPage) }, false);
      result.reload();
    } finally {
      setBulkBusy(false);
    }
  }

  async function startAiReview(notes: XhsNote[]) {
    if (activeAi || startingAi || !notes.length) return;
    setStartingAi(true);
    setAiError('');
    try {
      await xhs('startAiReview', { candidate_ids: notes.map((note) => note.id) });
      aiJob.reload();
    } catch (failure) {
      setAiError((failure as Error).message);
    } finally {
      setStartingAi(false);
    }
  }

  async function fetchSelectedContent() {
    if (!canSelect || bulkBusy || !picked.length) return;
    setBulkBusy(true); setError('');
    try {
      const response = await xhs<{ items: { id: number; error?: string }[] }>('batchFetchContent', {
        ids: picked.map((note) => note.id), kind: 'candidate',
      });
      const failed = (response?.items || []).filter((item) => item.error);
      setBulkResult({
        scope: selectionScope, kind: 'content', succeeded: picked.length - failed.length,
        failed: failed.map((item) => ({ key: String(item.id), title: String(item.id), reason: item.error || '' })),
      });
      result.reload();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBulkBusy(false);
    }
  }

  function prepareBulkKeep() {
    if (!picked.some((note) => aiResult(note)?.sentiment)) {
      void decideSelected('kept');
      return;
    }
    setBulkLabels(Object.fromEntries(pickedCandidates.map((note) => [reviewKey(note), confirmedLabel(note)])));
    setConfirmKeep(true);
  }

  async function importNote() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const response = await xhs<{ post: XhsNote }>('importNote', { url });
      setImporting(false);
      navigate(xhsNotesPath({ official: 'true', note: response.post.id }));
      result.reload();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const projectOptions = Object.fromEntries((dashboard.data?.projects || []).map((item) => [item.name, item.name]));
  const batchOptions = Object.fromEntries((history.data?.items || []).map((run) => [run.id, `${xhsTime(run.started_at)} · ${run.range}`]));
  if (runId && !batchOptions[runId]) batchOptions[runId] = runId.slice(0, 8);
  return <Stack className="xhs-page" gap="md">
    <Group justify="space-between"><div><Title order={1} size="h2">笔记与复核</Title>
      <Text size="sm" c="dimmed">复核候选、查看原帖和记录处理结果</Text></div>
      <Group gap="xs"><Button size="sm" variant="default" disabled={bulkBusy} leftSection={<IconRefresh size={16} />} onClick={result.reload}>刷新</Button>
        {canSelect && !!job?.unconfirmed && !activeAi && <Button size="sm" color="violet" variant="light"
          onClick={() => setAiResultsId('pending')}>查看待确认 AI 结果</Button>}
        {kept && <Button size="sm" onClick={() => { setUrl(''); setError(''); setImporting(true); }}>补录官方笔记</Button>}</Group>
    </Group>
    <Card withBorder><Group gap="xs">
      <SegmentedControl value={tab} disabled={bulkBusy} onChange={(value) => filter({ tab: value, runId: '' })} data={tabOptions} />
      <Select aria-label="内容状态" data={[
        { value: '', label: '全部内容' }, { value: 'fetched', label: '已采集内容' }, { value: 'unfetched', label: '未采集内容' },
      ]} value={contentStatus} disabled={bulkBusy} onChange={(value) => filter({ content: value || '' })} />
      <Select aria-label="项目" data={choices(projectOptions, '全部项目')} value={project}
        allowDeselect={false} disabled={bulkBusy} onChange={(value) => filter({ project: value || '' })} />
      {kept ? <>
        <Select aria-label="时间" data={timeOptions} value={hours} allowDeselect={false}
          onChange={(value) => filter({ hours: value || '', since: '', until: '' })} />
        <Select aria-label="情感" data={choices(sentimentLabel, '全部情感')} value={sentiment} allowDeselect={false}
          onChange={(value) => filter({ sentiment: value || '', followup: '' })} />
        {sentiment === 'negative' && <Select aria-label="处理状态" data={choices(followupLabel, '全部状态')} value={followup}
          allowDeselect={false} onChange={(value) => filter({ followup: value || '' })} />}
        <Select aria-label="来源" data={choices({ true: '官方笔记' }, '全部来源')} value={official ? 'true' : ''}
          allowDeselect={false} onChange={(value) => filter({ official: value || '' })} />
        <TextInput aria-label="搜索标题或作者" placeholder="搜索标题 / 作者" value={search} onChange={(event) => {
          setSearch(event.currentTarget.value);
          if (page !== 1) filter({});
        }} />
        {since && until && <Button size="compact-sm" variant="light" onClick={() => filter({ since: '', until: '' })}>
          {xhsTime(since)} 至 {xhsTime(until)} ×</Button>}
      </> : <Select aria-label="采集批次" data={choices(batchOptions, '全部批次')} value={runId}
        allowDeselect={false} disabled={bulkBusy} onChange={(value) => filter({ runId: value || '' })} />}
    </Group></Card>
    {canSelect && aiError && !candidate && <Alert color="red">{aiError}</Alert>}
    {canSelect && aiJob.data && <AiJobProgress job={aiJob.data}
      onResults={readyAiResultsId ? () => setAiResultsId(readyAiResultsId) : undefined} />}
    {outcome && <Alert color={outcome.failed.length ? 'orange' : 'teal'} role="status">
      <Text size="sm">
        {outcome.kind === 'content' ? '批量采集内容' : outcome.verdict === 'kept' ? '批量保留' : '批量忽略'}成功 {outcome.succeeded} 条
        {outcome.failed.length ? `，失败 ${outcome.failed.length} 条。` : '。'}
      </Text>
      {outcome.failed.length > 0 && <Stack gap={4} mt="xs">{outcome.failed.map((item) => (
        <Text key={item.key} size="xs">{item.title}：{item.reason}</Text>
      ))}</Stack>}
    </Alert>}
    {result.error && <Alert color="red">{result.error}</Alert>}
    {!result.data && !result.error && <Loader size="sm" />}
    {result.data && <Card withBorder>
      <Group justify="space-between" mb="sm">
        <Title order={2} size="h5">{tabOptions.find((item) => item.value === tab)?.label}</Title>
        <Text size="sm" c="dimmed">{result.data.total} 条</Text>
      </Group>
      {canSelect && rows.length > 0 && <Group justify="space-between" mb="sm">
        <Group gap="sm">
          <Checkbox label="全选本页" checked={allSelected} indeterminate={picked.length > 0 && !allSelected}
            disabled={bulkBusy} onChange={(event) => setSelection({
              scope: selectionScope,
              keys: new Set(event.currentTarget.checked ? rows.map(reviewKey) : []),
            })} />
          <Text size="sm" c="dimmed" aria-live="polite">已选 {picked.length} 条</Text>
        </Group>
        <Group gap="xs">
          <Button size="xs" variant="light" loading={bulkBusy}
            disabled={!pickedCandidates.length || startingAi || activeAi} onClick={fetchSelectedContent}>仅采集内容</Button>
          <Button size="xs" color="violet" variant="light" loading={startingAi}
            disabled={!pickedCandidates.length || bulkBusy || activeAi} onClick={() => startAiReview(pickedCandidates)}>AI 复核所选</Button>
          <Button size="xs" variant="light" disabled={!picked.length || bulkBusy || startingAi || pickedInAi} onClick={() => setConfirmIgnore(true)}>批量忽略</Button>
          <Button size="xs" loading={bulkBusy} disabled={!picked.length || startingAi || pickedInAi} onClick={prepareBulkKeep}>批量保留</Button>
        </Group>
      </Group>}
      <Stack gap={0}>
        {rows.map((item) => <Group key={reviewKey(item)}
          justify="space-between" py="sm" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
          {canSelect && <Checkbox aria-label={`选择${item.title || '无标题笔记'}`} checked={selected?.has(reviewKey(item)) ?? false}
            disabled={bulkBusy} onChange={(event) => selectOne(item, event.currentTarget.checked)} />}
          <Stack gap={4} style={{ minWidth: 0, flex: '1 1 250px' }}>
            <Group gap="xs"><Sentiment value={item.sentiment} />
              <AiBadge review={aiResult(item)} />
              {!kept && <Badge variant="light" color={item.content_fetched ? 'teal' : 'gray'}>
                {item.content_fetched ? '已采集内容' : '未采集内容'}
              </Badge>}
              {isInAiBatch(item) && <Badge color="violet" variant="outline">AI 复核中</Badge>}
              {item.sentiment === 'negative' && kept && <FollowupBadge value={item.followup} />}
              <Text size="xs" c="dimmed">{(item.projects || [item.keyword]).filter(Boolean).join('、')}</Text></Group>
            <Text fw={650} className="xhs-wrap">{item.title || '无标题'}</Text>
            <Group gap="xs"><Text size="xs" c="dimmed">{item.author || '未知作者'}</Text>
              {item.official && <Badge size="xs" variant="light">官方账号</Badge>}
              <NoteTimes note={item} />
              {kept && <Text size="xs" c="dimmed">{item.comments || 0} 条评论</Text>}</Group>
          </Stack>
          <Button variant="subtle" size="sm" disabled={bulkBusy} onClick={() => {
            if (kept) filter({ note: String(item.id) }, false);
            else { setError(''); setAiError(''); setManualSentiment(''); setCandidate(item); }
          }}>{tab === 'pending' ? '去复核 →' : '查看笔记 →'}</Button>
        </Group>)}
        {!rows.length && <Text size="sm" c="dimmed" py="md">当前没有符合条件的笔记。</Text>}
      </Stack>
      {result.data.total > pageSize && <Pagination mt="sm" value={page} total={Math.ceil(result.data.total / pageSize)}
        disabled={bulkBusy} onChange={(value) => filter({ page: String(value) }, false)} />}
    </Card>}
    {aiResultsId && <AiResultsDialog key={aiResultsId} id={aiResultsId} onClose={() => setAiResultsId('')}
      onApplied={() => { reloadNotes(); aiJob.reload(); }} />}
    {detail > 0 && <NoteDetail key={detail} id={detail} onChanged={result.reload} onClose={() => filter({ note: '' }, false)} />}
    <Modal opened={!!candidate} onClose={() => !busy && setCandidate(undefined)}
      title={<Group gap="xs"><Text>{tab === 'pending' ? '复核候选' : '已忽略候选'}</Text>
        <Button size="compact-xs" variant="subtle" disabled={candidateIndex <= 0 || busy}
          onClick={() => setCandidate(rows[candidateIndex - 1])}>上一条</Button>
        <Button size="compact-xs" variant="subtle" disabled={candidateIndex < 0 || candidateIndex >= rows.length - 1 || busy}
          onClick={() => setCandidate(rows[candidateIndex + 1])}>下一条</Button>
      </Group>} size="lg" centered>
      {candidate && <Stack gap="sm"><Sentiment value={candidate.sentiment} /><Text fw={650}>{candidate.title}</Text>
        <Group gap="xs"><Text size="sm">{candidate.author || '未知作者'}</Text><NoteTimes note={candidate} /></Group>
        <Text size="sm" className="xhs-wrap" style={{ whiteSpace: 'pre-wrap' }}>{candidate.content || '暂无正文'}</Text>
        <NoteImages urls={candidate.extra?.image_urls} />
        {candidateAi && <AiReport review={candidateAi} />}
        {!!candidate.extra?.comments_preview?.length && <details>
          <summary>同步评论（{candidate.extra.comments_preview.length} 条）</summary>
          <Stack gap="xs" mt="xs">{candidate.extra.comments_preview.map((comment, index) =>
            <CommentRow key={comment.id || index} comment={comment} />)}</Stack>
        </details>}
        {(candidate.guidance?.reason || candidate.guidance?.rule) && <Text size="sm" c="dimmed">AI / 规则依据：{candidate.guidance.reason || candidate.guidance.rule}</Text>}
        {(error || aiError) && <Alert color="red">{error || aiError}</Alert>}
        {isInAiBatch(candidate) && aiJob.data && <AiJobProgress job={aiJob.data} />}
        {canSelect && candidate.review_kind === 'candidate' && <Group>
          <Button variant="light" color="violet" size="xs" loading={startingAi}
            disabled={activeAi || busy} onClick={() => startAiReview([candidate])}>{candidateAi ? '重新 AI 复核' : 'AI 复核此笔记'}</Button>
          <Select size="xs" label="人工确认情绪" value={manualSentiment || confirmedLabel(candidate)} data={emotionChoices}
            disabled={busy || startingAi || !!isInAiBatch(candidate)} allowDeselect={false} onChange={(value) => setManualSentiment(value || '')} />
        </Group>}
        <Group justify="space-between"><OriginalLink url={candidate.url} />{tab === 'pending' && <Group gap="xs">
          <Button variant="default" disabled={busy || startingAi || !!isInAiBatch(candidate)} onClick={() => decide('noise')}>忽略候选</Button>
          <Button loading={busy} disabled={startingAi || !!isInAiBatch(candidate)} onClick={() => decide('kept')}>
            {candidateAi?.sentiment ? '确认保留入库' : '保留入库'}
          </Button></Group>}</Group>
      </Stack>}
    </Modal>
    <Modal opened={confirmKeep} onClose={() => setConfirmKeep(false)} title="人工确认批量入库" size="lg" centered>
      <Stack gap="sm">
        <Text size="sm" c="dimmed">请确认所选 {picked.length} 条笔记的情绪标签。</Text>
        {pickedCandidates.map((note) => <Group key={reviewKey(note)} justify="space-between" align="center">
          <Group gap={6}><Text size="sm">{note.title || '无标题'}</Text><AiBadge review={aiResult(note)} /></Group>
          <Select aria-label={`确认${note.title || '无标题'}的情绪`} size="xs" value={bulkLabels[reviewKey(note)] ?? confirmedLabel(note)}
            data={emotionChoices} allowDeselect={false} onChange={(value) => {
              if (value) setBulkLabels((labels) => ({ ...labels, [reviewKey(note)]: value }));
            }} />
        </Group>)}
        <Group justify="end">
          <Button variant="default" onClick={() => setConfirmKeep(false)}>取消</Button>
          <Button disabled={!picked.length || pickedInAi} onClick={() => decideSelected('kept', bulkLabels)}>确认批量入库</Button>
        </Group>
      </Stack>
    </Modal>
    <Modal opened={confirmIgnore} onClose={() => setConfirmIgnore(false)} title="批量忽略候选" centered>
      <Stack gap="sm">
        <Text size="sm">确定忽略所选的 {picked.length} 条候选笔记？</Text>
        <Group justify="end">
          <Button variant="default" onClick={() => setConfirmIgnore(false)}>取消</Button>
          <Button color="orange" disabled={!picked.length} onClick={() => decideSelected('noise')}>确认忽略</Button>
        </Group>
      </Stack>
    </Modal>
    <Modal opened={importing} onClose={() => !busy && setImporting(false)} title="补录官方笔记" centered>
      <Stack><TextInput type="url" label="小红书原帖链接" value={url} onChange={(event) => setUrl(event.currentTarget.value)} />
        <Text size="sm" c="dimmed">确认原帖作者属于已启用的官方账号后，补录到对应项目。</Text>
        {error && <Alert color="red">{error}</Alert>}
        <Group justify="end"><Button disabled={!url.trim()} loading={busy} onClick={importNote}>验证并补录</Button></Group>
      </Stack>
    </Modal>
  </Stack>;
}
