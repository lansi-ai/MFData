import { Group, Text, Badge } from '@mantine/core';

interface Props {
  count: number;
  labels: { label: string; value: string }[];
}

export default function DataSummary({ count, labels }: Props) {
  return (
    <Group gap="md" mb="md">
      <Text size="sm" fw={600}>共 <Text span fw={700} c="violet" inherit>{count}</Text> 条数据</Text>
      {labels.map((l) => (
        <Badge key={l.label} variant="light" color="gray" size="sm">
          {l.label}: {l.value}
        </Badge>
      ))}
    </Group>
  );
}
