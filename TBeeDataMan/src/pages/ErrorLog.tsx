import { useState, useEffect } from 'react';
import { Card, Button, Group, Text, Collapse } from '@mantine/core';
import { IconRefresh, IconTrash } from '@tabler/icons-react';

interface ErrorEntry {
  id: string;
  time: string;
  source: string;
  message: string;
  stack: string;
}

declare global { interface Window { electronAPI: any; } }

function formatTime(iso: string) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function ErrorLog() {
  const [logs, setLogs] = useState<ErrorEntry[]>([]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => { load(); }, []);

  async function load() {
    try { setLogs(await window.electronAPI.getErrorLog()); } catch {}
  }

  async function clear() {
    await window.electronAPI.clearErrorLog();
    setLogs([]);
  }

  function toggleExpand(id: string) {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div>
      <Group mb="lg" justify="space-between">
        <Text size="xl" fw={700}>错误日志</Text>
        <Group>
          <Button size="sm" variant="outline" leftSection={<IconRefresh size={14} />} onClick={load}>刷新</Button>
          <Button size="sm" variant="outline" color="red" leftSection={<IconTrash size={14} />} onClick={clear}>清空</Button>
        </Group>
      </Group>
      {logs.length === 0 ? (
        <Card withBorder p="xl"><Text c="dimmed" ta="center">暂无错误日志</Text></Card>
      ) : (
        logs.map((log) => (
          <Card key={log.id} withBorder mb="xs" padding="sm">
            <Group gap="xs" mb={4}>
              <Text size="xs" c="dimmed">{formatTime(log.time)}</Text>
              <Text size="xs" fw={500}>{log.source}</Text>
              <Text size="xs" c="red" style={{ flex: 1 }}>{log.message}</Text>
              {log.stack && (
                <Text size="xs" c="violet" style={{ cursor: 'pointer' }} onClick={() => toggleExpand(log.id)}>
                  {expanded[log.id] ? '收起' : '详情'}
                </Text>
              )}
            </Group>
            <Collapse in={!!expanded[log.id]}>
              <pre style={{ fontSize: 11, whiteSpace: 'pre-wrap', margin: 0, color: '#888', background: 'var(--mantine-color-gray-0)', padding: 8, borderRadius: 4 }}>{log.stack}</pre>
            </Collapse>
          </Card>
        ))
      )}
    </div>
  );
}
