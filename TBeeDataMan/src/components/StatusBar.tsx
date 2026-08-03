import { Alert, MantineColor } from '@mantine/core';
import { IconInfoCircle, IconCheck, IconAlertCircle } from '@tabler/icons-react';

interface Props {
  type: 'info' | 'success' | 'error';
  message: string;
}

const config: Record<string, { color: MantineColor; icon: typeof IconInfoCircle }> = {
  info: { color: 'blue', icon: IconInfoCircle },
  success: { color: 'green', icon: IconCheck },
  error: { color: 'red', icon: IconAlertCircle },
};

export default function StatusBar({ type, message }: Props) {
  if (!message) return null;
  const { color, icon: Icon } = config[type];
  return (
    <Alert color={color} icon={<Icon size={16} />} p="xs" mb="md">
      {message}
    </Alert>
  );
}
