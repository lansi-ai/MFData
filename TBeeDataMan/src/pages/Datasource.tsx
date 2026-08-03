import { useState, useEffect } from 'react';
import { Card, Button, Group, Text, TextInput, ActionIcon, Badge, Stack } from '@mantine/core';
import { IconSearch, IconDownload, IconTrash, IconExternalLink } from '@tabler/icons-react';
import StatusBar from '../components/StatusBar';
import EmptyState from '../components/EmptyState';
import DataSummary from '../components/DataSummary';
import type { DatasourceItem } from '../types';

declare global { interface Window { electronAPI: any; } }

export default function Datasource() {
  const [apiKey, setApiKey] = useState('');
  const [editing, setEditing] = useState(false);
  const [items, setItems] = useState<DatasourceItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: 'info' | 'success' | 'error'; msg: string }>({ type: 'info', msg: '' });

  useEffect(() => { loadApiKey(); }, []);

  async function loadApiKey() {
    try { const cfg = await window.electronAPI.getConfig(); setApiKey(cfg.deepseekApiKey || ''); } catch {}
  }

  async function saveApiKey() {
    await window.electronAPI.saveConfig({ deepseekApiKey: apiKey });
    setEditing(false);
    setStatus({ type: 'success', msg: 'API Key 已保存' });
  }

  async function startFetch() {
    if (!apiKey) { setStatus({ type: 'error', msg: '请先配置 DeepSeek API Key' }); return; }
    setLoading(true);
    setStatus({ type: 'info', msg: '正在通过 AI 推荐数据源...' });
    setItems([]);
    try {
      const result = await window.electronAPI.datasourceFetch({ apiKey });
      if (result.success) {
        setItems(result.items);
        setStatus({ type: 'success', msg: `推荐完成，共 ${result.count} 个网站` });
      } else {
        setStatus({ type: 'error', msg: result.error || '请求失败' });
      }
    } catch (e: any) { setStatus({ type: 'error', msg: e.message }); }
    setLoading(false);
  }

  async function exportData() {
    try {
      const result = await window.electronAPI.datasourceExport({ items });
      if (result.success) {
        window.electronAPI.openFile(result.filepath);
      }
    } catch {}
  }

  function clearAll() { setItems([]); setStatus({ type: 'info', msg: '' }); }

  // Group by category > subcategory
  const grouped: Record<string, Record<string, DatasourceItem[]>> = {};
  for (const item of items) {
    const cat = item.category || '其他';
    const sub = item.subcategory || '其他';
    if (!grouped[cat]) grouped[cat] = {};
    if (!grouped[cat][sub]) grouped[cat][sub] = [];
    grouped[cat][sub].push(item);
  }

  return (
    <div>
      <Text size="xl" fw={700} mb="lg">AI 推荐数据源</Text>
      <Group mb="md" wrap="wrap">
        <TextInput
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder="DeepSeek API Key"
          disabled={!editing && !!apiKey}
          w={320}
        />
        {editing || !apiKey ? (
          <Button size="sm" onClick={saveApiKey} disabled={!apiKey}>保存</Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>修改</Button>
        )}
        <Button leftSection={<IconSearch size={16} />} loading={loading} onClick={startFetch}>获取推荐</Button>
        <Button variant="outline" leftSection={<IconDownload size={16} />} onClick={exportData} disabled={items.length === 0}>导出 Excel</Button>
        <Button variant="outline" leftSection={<IconTrash size={16} />} onClick={clearAll} disabled={items.length === 0}>清除结果</Button>
      </Group>
      <StatusBar type={status.type} message={status.msg} />
      {items.length > 0 ? (
        <Card withBorder p="md">
          <DataSummary count={items.length} labels={[{ label: '来源', value: 'DeepSeek AI' }]} />
          {Object.entries(grouped).map(([cat, subs]) => (
            <div key={cat} style={{ marginBottom: 20 }}>
              <Text fw={700} size="lg" mb="sm">{cat}</Text>
              <Stack gap="md">
                {Object.entries(subs).map(([sub, sites]) => (
                  <div key={sub}>
                    <Badge size="lg" variant="light" color="violet" mb="xs">{sub}</Badge>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 8 }}>
                      {sites.map((s, i) => (
                        <Card key={i} withBorder padding="sm">
                          <Group gap={4} wrap="nowrap">
                            <Text size="sm" fw={600} style={{ flex: 1 }}>{s.name}</Text>
                            <ActionIcon size="sm" variant="subtle" onClick={() => window.electronAPI.openExternal(s.url)}>
                              <IconExternalLink size={14} />
                            </ActionIcon>
                          </Group>
                          <Text size="xs" c="dimmed" mt={2}>{s.description}</Text>
                        </Card>
                      ))}
                    </div>
                  </div>
                ))}
              </Stack>
            </div>
          ))}
        </Card>
      ) : (
        <EmptyState title="暂无推荐" description="输入 DeepSeek API Key 后点击「获取推荐」" />
      )}
    </div>
  );
}
