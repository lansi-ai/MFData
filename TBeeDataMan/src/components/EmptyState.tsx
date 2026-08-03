import { Card, Center, Text, Stack } from '@mantine/core';
import { IconDatabaseOff } from '@tabler/icons-react';

interface Props {
  title?: string;
  description?: string;
}

export default function EmptyState({
  title = '暂无数据',
  description = '点击「抓取数据」按钮开始获取',
}: Props) {
  return (
    <Card
      className="empty-card"
      p="xl"
      style={{ minHeight: 260 }}
    >
      <Center h={220}>
        <Stack gap={12} align="center">
          {/* Icon with soft outer glow */}
          <IconDatabaseOff
            size={48}
            stroke={1.0}
            className="icon-glow"
          />
          {/* Primary title — large weight */}
          <Text size="xl" fw={600} className="t-primary">
            {title}
          </Text>
          {/* Helper text — dimmed & smaller */}
          <Text size="sm" className="t-helper" style={{ maxWidth: 280, textAlign: 'center' }}>
            {description}
          </Text>
        </Stack>
      </Center>
    </Card>
  );
}
