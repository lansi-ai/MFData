import { Modal, Button, Progress, Text, Group, Stack } from '@mantine/core';
import { useAppStore } from '../store/appStore';

interface Props {
  opened: boolean;
  onClose: () => void;
}

function formatReleaseDate(iso?: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch { return iso; }
}

export default function UpdateModal({ opened, onClose }: Props) {
  const { updateInfo, updatePercent, updateDownloaded } = useAppStore();

  async function handleDownload() {
    try { await window.electronAPI.downloadUpdate(); } catch (e) { console.error(e); }
  }

  async function handleInstall() {
    try { await window.electronAPI.installUpdate(); } catch (e) { console.error(e); }
  }

  return (
    <Modal opened={opened} onClose={onClose} title="版本更新" centered size="sm">
      <Stack gap="md">
        {updateInfo && (
          <Text size="sm">
            发现新版本 <b>v{updateInfo.version}</b>
            {formatReleaseDate(updateInfo.releaseDate) ? ` (${formatReleaseDate(updateInfo.releaseDate)})` : ''}
          </Text>
        )}
        {!updateDownloaded && updatePercent === 0 && (
          <Button fullWidth onClick={handleDownload}>下载更新</Button>
        )}
        {updatePercent > 0 && !updateDownloaded && (
          <>
            <Progress value={updatePercent} size="lg" animated />
            <Text size="xs" ta="center" c="dimmed">{updatePercent}%</Text>
          </>
        )}
        {updateDownloaded && (
          <Button fullWidth color="green" onClick={handleInstall}>
            安装并重启
          </Button>
        )}
      </Stack>
    </Modal>
  );
}
