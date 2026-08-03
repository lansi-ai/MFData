import { Group, Pagination, Select } from '@mantine/core';

interface Props {
  page: number;
  total: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

const PAGE_SIZES = [
  { value: '10', label: '10条/页' },
  { value: '20', label: '20条/页' },
  { value: '30', label: '30条/页' },
  { value: '50', label: '50条/页' },
];

export default function PaginationBar({ page, total, pageSize, onPageChange, onPageSizeChange }: Props) {
  const totalPages = Math.ceil(total / pageSize);

  return (
    <Group justify="center" mt="md" gap="md">
      <Pagination total={totalPages} value={page} onChange={onPageChange} size="sm" />
      <Select
        data={PAGE_SIZES}
        value={String(pageSize)}
        onChange={(v) => onPageSizeChange(Number(v))}
        size="xs"
        w={100}
      />
    </Group>
  );
}
