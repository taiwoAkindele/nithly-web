import { Columns3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

/** Which columns a list shows beside each row's name. */
export const ColumnsMenu = <Column extends string>({
  all,
  usual,
  labels,
  columns,
  onChange,
}: {
  all: readonly Column[];
  usual: readonly Column[];
  labels: Readonly<Record<Column, string>>;
  columns: readonly Column[];
  onChange: (columns: Column[]) => void;
}) => (
  // Not modal: the page behind stays reachable, rather than hidden with its controls still in it.
  <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild>
      <Button size="sm" variant="secondary">
        <Columns3 aria-hidden /> Columns
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="max-h-[min(28rem,60dvh)]">
      <DropdownMenuLabel>Show beside the name</DropdownMenuLabel>
      {all.map((column) => (
        <DropdownMenuCheckboxItem
          key={column}
          checked={columns.includes(column)}
          // The menu stays open, to choose several.
          onSelect={(event) => event.preventDefault()}
          onCheckedChange={(checked) =>
            onChange(all.filter((item) => (item === column ? checked : columns.includes(item))))
          }
        >
          {labels[column]}
        </DropdownMenuCheckboxItem>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => onChange([...usual])}>
        Use the usual columns
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);
