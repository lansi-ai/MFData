import { useState, useEffect } from 'react';
import { Card, Button, Group, Text, TextInput, Select, Badge, Table, Slider, Stack, Divider } from '@mantine/core';
import { IconPlug, IconPlugOff, IconSearch, IconAutomation, IconTextSize, IconZoomIn } from '@tabler/icons-react';
import StatusBar from '../components/StatusBar';
import { useAppStore } from '../store/appStore';
import type { ProxyTestResults, ProxyTestResult } from '../types';

declare global { interface Window { electronAPI: any; } }

export default function Settings() {
  const { proxy, proxyType, saveProxy } = useAppStore();
  const fontScale = useAppStore((s) => s.fontScale);
  const uiScale = useAppStore((s) => s.uiScale);
  const setFontScale = useAppStore((s) => s.setFontScale);
  const setUiScale = useAppStore((s) => s.setUiScale);
  const saveDisplayScale = useAppStore((s) => s.saveDisplayScale);
  const [url, setUrl] = useState(proxy);
  const [type, setType] = useState(proxyType);
  const [testResults, setTestResults] = useState<ProxyTestResults | null>(null);
  const [testLoading, setTestLoading] = useState(false);
  const [status, setStatus] = useState<{ type: 'info' | 'success' | 'error'; msg: string }>({ type: 'info', msg: '' });
  const [xhsCfg, setXhsCfg] = useState({ llmApiKey: '', llmBaseUrl: '', llmModel: '', xhsLimit: 30 });
  const [xhsStatus, setXhsStatus] = useState<{ type: 'info' | 'success' | 'error'; msg: string }>({ type: 'info', msg: '' });
  const [xhsSaving, setXhsSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

  // 输入框与已保存的配置保持同步（保存/停用后生效）
  useEffect(() => { setUrl(proxy); setType(proxyType); }, [proxy, proxyType]);

  useEffect(() => {
    void window.electronAPI.getConfig().then((cfg: any) => {
      setXhsCfg({
        llmApiKey: cfg?.llmApiKey || '',
        llmBaseUrl: cfg?.llmBaseUrl || '',
        llmModel: cfg?.llmModel || '',
        xhsLimit: Number(cfg?.xhsLimit || 30),
      });
    }).catch(() => {});
  }, []);

  // 是否已启用代理（以已保存的配置为准）
  const hasProxy = !!proxy.trim();

  async function handleSave() {
    const u = url.trim();
    await saveProxy(u, type);
    setStatus({ type: 'success', msg: u ? '代理配置已保存' : '代理已停用' });
  }

  // 停用（清空）代理配置
  async function handleStop() {
    await saveProxy('', 'http');
    setUrl('');
    setType('http');
    setStatus({ type: 'info', msg: '代理已停用' });
  }

  async function handleSaveXhs() {
    setXhsSaving(true); setXhsStatus({ type: 'info', msg: '正在保存…' });
    try {
      const result = await window.electronAPI.saveConfig({
        llmApiKey: xhsCfg.llmApiKey.trim(),
        llmBaseUrl: xhsCfg.llmBaseUrl.trim(),
        llmModel: xhsCfg.llmModel.trim(),
        xhsLimit: Math.max(1, Math.min(1000, Number(xhsCfg.xhsLimit) || 30)),
      });
      if (!result?.success) throw new Error(result?.error || '保存失败');
      setXhsStatus({ type: 'success', msg: '小红书舆情与 AI 复核配置已保存' });
    } catch (e: any) {
      setXhsStatus({ type: 'error', msg: e.message });
    } finally {
      setXhsSaving(false);
    }
  }

  async function handleExportXhs() {
    setExporting(true); setXhsStatus({ type: 'info', msg: '正在导出…' });
    try {
      const result = await window.electronAPI.xhsExportDb();
      if (result?.canceled) { setXhsStatus({ type: 'info', msg: '已取消导出' }); return; }
      if (!result?.success) throw new Error(result?.error || '导出失败');
      setXhsStatus({ type: 'success', msg: `已导出到 ${result.folder}` });
    } catch (e: any) {
      setXhsStatus({ type: 'error', msg: e.message });
    } finally {
      setExporting(false);
    }
  }

  async function handleTest() {
    setTestLoading(true);
    setStatus({ type: 'info', msg: '正在测试连接...' });
    setTestResults(null);
    try {
      const result = await window.electronAPI.testProxy({ proxy: url, proxyType: type });
      setTestResults(result);
      setStatus({ type: 'success', msg: '测试完成' });
    } catch (e: any) { setStatus({ type: 'error', msg: e.message }); }
    setTestLoading(false);
  }

  async function handleDetect() {
    setStatus({ type: 'info', msg: '正在检测系统代理...' });
    try {
      const result = await window.electronAPI.detectProxy();
      if (result.found && result.proxy) {
        setUrl(result.proxy.url);
        setType(result.proxy.type || 'http');
        setStatus({ type: 'success', msg: '已检测到系统代理' });
      } else {
        setStatus({ type: 'info', msg: '未检测到系统代理' });
      }
    } catch (e: any) { setStatus({ type: 'error', msg: e.message }); }
  }

  function renderResult(label: string, r: ProxyTestResult | null) {
    if (!r) return <Text size="xs" c="dimmed">N/A</Text>;
    return (
      <Group gap={4}>
        <Badge size="xs" color={r.success ? 'green' : 'red'}>{r.success ? 'OK' : 'FAIL'}</Badge>
        {r.success && r.elapsed != null && <Text size="xs" c="dimmed">{r.elapsed}ms</Text>}
        {!r.success && r.error && <Text size="xs" c="red">{r.error}</Text>}
      </Group>
    );
  }

  return (
    <div>
      <Text size="xl" fw={700} mb="lg">全局设置</Text>

      <Card withBorder p="md" mb="md">
        <Group mb="sm">
          <IconTextSize size={18} color="var(--mantine-color-blue-6)" />
          <Text fw={600} size="sm">显示设置</Text>
          <Badge size="xs" variant="light">拖动即预览</Badge>
        </Group>
        <Stack gap="lg">
          <div>
            <Group justify="space-between" mb={4}>
              <Group gap={6}>
                <IconTextSize size={16} />
                <Text size="sm" fw={500}>字体大小</Text>
              </Group>
              <Text size="sm" c="dimmed">{fontScale}%</Text>
            </Group>
            <Slider
              min={85}
              max={150}
              step={5}
              value={fontScale}
              onChange={setFontScale}
              onChangeEnd={(v) => saveDisplayScale(v, uiScale)}
              marks={[{ value: 85, label: '小' }, { value: 100, label: '100%' }, { value: 150, label: '大' }]}
            />
            <Text size="xs" c="dimmed">只调整文字，不改变控件和间距。</Text>
          </div>
          <Divider />
          <div>
            <Group justify="space-between" mb={4}>
              <Group gap={6}>
                <IconZoomIn size={16} />
                <Text size="sm" fw={500}>界面大小</Text>
              </Group>
              <Text size="sm" c="dimmed">{uiScale}%</Text>
            </Group>
            <Slider
              min={80}
              max={130}
              step={5}
              value={uiScale}
              onChange={setUiScale}
              onChangeEnd={(v) => saveDisplayScale(fontScale, v)}
              marks={[{ value: 80, label: '紧凑' }, { value: 100, label: '100%' }, { value: 130, label: '大' }]}
            />
            <Text size="xs" c="dimmed">整体缩放界面（文字、表格、按钮一起变）。</Text>
          </div>
          <Group justify="flex-end">
            <Button variant="light" onClick={() => saveDisplayScale(100, 100)}>恢复默认</Button>
          </Group>
        </Stack>
      </Card>

      <Card withBorder p="md" mb="md">
        <Group mb="sm">
          {hasProxy ? <IconPlug size={18} color="var(--mantine-color-teal-6)" /> : <IconPlugOff size={18} color="var(--mantine-color-gray-5)" />}
          <Text fw={600} size="sm">代理配置</Text>
          <Badge size="xs" color={hasProxy ? 'teal' : 'gray'}>{hasProxy ? '已启用' : '未启用'}</Badge>
        </Group>
        <Group wrap="wrap" mb="sm">
          <TextInput w={320} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://host:port" size="sm" />
          <Select
            w={120}
            data={[{ value: 'http', label: 'HTTP' }, { value: 'socks5', label: 'SOCKS5' }]}
            value={type}
            onChange={(v) => setType(v || 'http')}
            size="sm"
          />
        </Group>
        <Group>
          <Button size="sm" onClick={handleSave} disabled={!hasProxy && !url.trim()}>保存</Button>
          {hasProxy && (
            <Button size="sm" variant="outline" color="red" onClick={handleStop}>停止</Button>
          )}
          <Button size="sm" variant="outline" leftSection={<IconSearch size={14} />} onClick={handleTest} loading={testLoading}>测试连接</Button>
          <Button size="sm" variant="outline" leftSection={<IconAutomation size={14} />} onClick={handleDetect}>自动检测</Button>
        </Group>
      </Card>

      <Card withBorder p="md" mb="md">
        <Group mb="sm">
          <IconAutomation size={18} color="var(--mantine-color-violet-6)" />
          <Text fw={600} size="sm">小红书舆情与 AI 复核配置</Text>
          <Badge size="xs" variant="light" color={xhsCfg.llmApiKey ? 'teal' : 'gray'}>
            {xhsCfg.llmApiKey ? 'AI 已配置' : 'AI 未配置'}
          </Badge>
        </Group>
        <Stack gap="sm">
          <TextInput
            label="AI 接口地址" size="sm"
            placeholder="https://api.deepseek.com"
            value={xhsCfg.llmBaseUrl}
            onChange={(event) => setXhsCfg((prev) => ({ ...prev, llmBaseUrl: event.currentTarget.value }))}
          />
          <Group grow>
            <TextInput
              label="AI 模型" size="sm" placeholder="deepseek-flash"
              value={xhsCfg.llmModel}
              onChange={(event) => setXhsCfg((prev) => ({ ...prev, llmModel: event.currentTarget.value }))}
            />
            <TextInput
              label="AI API Key" size="sm" type="password" placeholder="用于 AI 复核"
              value={xhsCfg.llmApiKey}
              onChange={(event) => setXhsCfg((prev) => ({ ...prev, llmApiKey: event.currentTarget.value }))}
            />
          </Group>
          <TextInput
            label="每词入库上限" size="sm" type="number" min={1} max={1000}
            value={String(xhsCfg.xhsLimit)}
            onChange={(event) => setXhsCfg((prev) => ({ ...prev, xhsLimit: Number(event.currentTarget.value) }))}
          />
          <Text size="xs" c="dimmed">这些配置只影响小红书舆情模块；保存后下次采集/复核生效。</Text>
          <Group justify="space-between">
            <Group>
              <Button size="sm" loading={xhsSaving} onClick={handleSaveXhs}>保存配置</Button>
              <Button size="sm" variant="outline" loading={exporting} onClick={handleExportXhs}>导出舆情数据库备份</Button>
            </Group>
            <Text size="xs" c="dimmed">导出配置库 + 数据库两个文件</Text>
          </Group>
          <StatusBar type={xhsStatus.type} message={xhsStatus.msg} />
        </Stack>
      </Card>

      <StatusBar type={status.type} message={status.msg} />

      {testResults && (
        <Card withBorder p="md">
          <Text fw={600} size="sm" mb="md">连接测试结果</Text>
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>站点</Table.Th>
                <Table.Th>直连</Table.Th>
                <Table.Th>代理</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {Object.entries(testResults.direct).map(([site, r]) => (
                <Table.Tr key={site}>
                  <Table.Td>{site}</Table.Td>
                  <Table.Td>{renderResult('直连', r)}</Table.Td>
                  <Table.Td>{renderResult('代理', testResults.proxy[site] || null)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
    </div>
  );
}
