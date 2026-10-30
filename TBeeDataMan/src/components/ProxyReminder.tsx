import { Modal, Text, Group, Button, ThemeIcon } from '@mantine/core';
import { IconPlugOff } from '@tabler/icons-react';

interface Props {
  opened: boolean;
  onClose: () => void;
  onGoConfig: () => void;
}

export default function ProxyReminder({ opened, onClose, onGoConfig }: Props) {
  return (
    <Modal opened={opened} onClose={onClose} title="未配置代理" centered size="sm">
      <Group gap="sm" mb="md" align="flex-start" wrap="nowrap">
        <ThemeIcon color="yellow" variant="light" radius="xl" size={36}>
          <IconPlugOff size={20} />
        </ThemeIcon>
        <Text size="sm" style={{ lineHeight: 1.6 }}>
          抓取数据前需要先配置代理，是否前往「全局设置」页面进行配置？
        </Text>
      </Group>
      <Group justify="flex-end" gap="md">
        <Button variant="default" onClick={onClose}>取消</Button>
        <Button onClick={onGoConfig}>去配置</Button>
      </Group>
    </Modal>
  );
}
