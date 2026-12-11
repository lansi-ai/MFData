import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Badge, Button, Card, Group, Loader, Modal, Select, Stack, Text, TextInput, Title } from '@mantine/core';
import { useXhsResource, xhs, xhsNotesPath } from '../utils/xhsWorkbench';
import type { XhsAccount, XhsDashboardData } from '../utils/xhsWorkbench';
import './XhsWorkbench.css';

export default function XhsAccounts() {
  const navigate = useNavigate();
  const list = useXhsResource<XhsAccount[]>('accounts');
  const dashboard = useXhsResource<XhsDashboardData>('dashboard', { hours: 24 });
  const projects = (dashboard.data?.projects || []).map((project) => project.name);
  const [form, setForm] = useState<XhsAccount>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function open(account?: XhsAccount) {
    setError('');
    setForm(account || { id: '', profile: '', name: '', project: projects[0] || '', enabled: true });
  }
  async function save(account: XhsAccount) {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await xhs(account.id ? 'editAccount' : 'addAccount', { ...account });
      setForm(undefined);
      list.reload();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <Stack className="xhs-page">
    <Group justify="space-between" align="end"><div><Title order={1} size="h2">官方账号</Title>
      <Text size="sm" c="dimmed">按小红书账号 ID 识别官方笔记与官方回复</Text></div>
      <Button onClick={() => open()}>添加官方账号</Button></Group>
    {(list.error || (!form && error)) && <Alert color="red">{list.error || error}</Alert>}
    {!list.data && !list.error && <Loader size="sm" />}
    {list.data && <Card withBorder>
      <Group justify="space-between" mb="sm"><Title order={2} size="h5">账号列表</Title>
        <Button size="compact-sm" variant="subtle" onClick={() => navigate(xhsNotesPath({ official: 'true' }))}>查看官方笔记 →</Button></Group>
      {list.data.map((account) => <Group key={account.id} justify="space-between" py="sm" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
        <div><Group gap="xs"><Text fw={650}>{account.name}</Text><Badge variant="light" color={account.enabled ? 'teal' : 'gray'}>
          {account.enabled ? '已启用' : '已停用'}</Badge><Text size="xs" c="dimmed">{account.project}</Text></Group>
          <Text size="xs" c="dimmed" className="xhs-wrap">{account.profile}</Text></div>
        <Group gap="xs"><Button size="xs" variant="default" disabled={busy} onClick={() => open(account)}>编辑</Button>
          <Button size="xs" variant="default" disabled={busy} onClick={() => save({ ...account, enabled: !account.enabled })}>
            {account.enabled ? '停用' : '启用'}</Button></Group>
      </Group>)}
      {!list.data.length && <Text size="sm" c="dimmed">还没有官方账号。</Text>}
    </Card>}
    <Modal opened={!!form} onClose={() => !busy && setForm(undefined)} title={form?.id ? '编辑官方账号' : '添加官方账号'} centered>
      {form && <Stack gap="sm">
        <TextInput label="小红书主页链接" type="url" value={form.profile} readOnly={!!form.id}
          onChange={(event) => setForm({ ...form, profile: event.currentTarget.value })} />
        <TextInput label="显示名称" value={form.name} onChange={(event) => setForm({ ...form, name: event.currentTarget.value })} />
        <Select label="所属项目" data={projects} value={form.project} allowDeselect={false}
          onChange={(value) => setForm({ ...form, project: value || '' })} />
        {error && <Alert color="red">{error}</Alert>}
        <Group justify="end"><Button loading={busy} disabled={!form.profile.trim() || !form.name.trim() || !form.project}
          onClick={() => save(form)}>保存账号</Button></Group>
      </Stack>}
    </Modal>
  </Stack>;
}
