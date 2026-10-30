import { Table, ScrollArea, Badge } from '@mantine/core';

export interface Column {
  key: string;
  header: string;
  width?: number | string;
  render?: (value: any, row: any) => React.ReactNode;
  center?: boolean;
}

interface Props {
  columns: Column[];
  data: any[];
  striped?: boolean;
  highlightOnHover?: boolean;
  maxHeight?: number | string;
}

function getRankBadge(rank: number) {
  if (rank === 1) return <Badge size="sm" color="red" variant="filled">1</Badge>;
  if (rank === 2) return <Badge size="sm" color="orange" variant="filled">2</Badge>;
  if (rank === 3) return <Badge size="sm" color="yellow" variant="filled">3</Badge>;
  return <Badge size="sm" color="gray" variant="light">{rank}</Badge>;
}

export default function DataTable({ columns, data, striped = true, highlightOnHover = true, maxHeight }: Props) {
  return (
    <ScrollArea style={maxHeight ? { height: maxHeight } : undefined}>
      <Table striped={striped} highlightOnHover={highlightOnHover} withTableBorder>
        <Table.Thead>
          <Table.Tr>
            {columns.map((col) => (
              <Table.Th key={col.key} ta={col.center ? 'center' : 'left'} style={col.width ? { width: col.width } : undefined}>
                {col.header}
              </Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {data.map((row, i) => (
            <Table.Tr key={i}>
              {columns.map((col) => {
                const value = row[col.key];
                const isRank = col.key === 'rank' && typeof value === 'number';
                return (
                  <Table.Td key={col.key} ta={col.center ? 'center' : 'left'}>
                    {col.render ? col.render(value, row) : (isRank ? getRankBadge(value) : value ?? '-')}
                  </Table.Td>
                );
              })}
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </ScrollArea>
  );
}
