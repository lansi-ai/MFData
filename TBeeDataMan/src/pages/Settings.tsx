import { useState, useEffect } from 'react';
import { Card, Button, Group, Text, TextInput, Select, Badge, Table } from '@mantine/core';
import { IconPlug, IconPlugOff, IconSearch, IconAutomation } from '@tabler/icons-react';
import StatusBar from '../components/StatusBar';
import { useAppStore } from '../store/appStore';
import type { ProxyTestResults, ProxyTestResult } from '../types';

declare global { interface Window { electronAPI: any; } }

export default function Settings() {
  const { proxy, proxyType, saveProxy } = useAppStore();
  const [url, setUrl] = useState(proxy);
  const [type, setType] = useState(proxyType);
  const [testResults, setTestResults] = useState<ProxyTestResults | null>(null);
  const [testLoading, setTestLoading] = useState(false);
  const [status, setStatus] = useState<{ type: 'info' | 'success' | 'error'; msg: string }>({ type: 'info', msg: '' });

  // 输入框与已保存的配置保持同步（保存/停用后生效）
  useEffect(() => { setUrl(proxy); setType(proxyType); }, [proxy, proxyType]);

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
