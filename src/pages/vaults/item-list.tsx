import { EllipsisIcon, FolderInputIcon, PencilIcon, Trash2Icon } from 'lucide-react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { SecretField } from '@/components/secret-field';
import { LetterIcon } from '@/layouts/page-header';
import { credentialRef, recordPath } from '@/records/model';
import type { VaultItem } from '@/vault/item-service';

export const itemPath = (item: VaultItem) => recordPath(credentialRef(item));

/** The line under an item's name: the key of a single value, or a field that isn't secret. */
const summaryOf = (item: VaultItem): string => {
  if (item.kind === 'single') return item.fields[0]?.label ?? '';
  const visible = item.fields.find((field) => !field.hidden);
  return visible?.value ?? `${item.fields.length} fields`;
};

/** The value shown in the list, masked: the single value, or a group's first secret field. */
const listedField = (item: VaultItem) =>
  item.fields.find((field) => field.hidden) ?? item.fields[0];

const Tags = ({ tags }: { tags: string[] }) => {
  if (tags.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Tags">
      {tags.map((tag) => (
        <li key={tag}>
          <Badge>{tag}</Badge>
        </li>
      ))}
    </ul>
  );
};

const ItemMenu = ({
  item,
  onEdit,
  onMove,
  onDelete,
}: {
  item: VaultItem;
  onEdit: () => void;
  onMove: () => void;
  onDelete: () => void;
}) => {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={`More actions for ${item.name}`}>
          <EllipsisIcon aria-hidden />
          <span aria-hidden>More</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{item.name}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={onEdit}>
          <PencilIcon aria-hidden />
          Edit
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onMove}>
          <FolderInputIcon aria-hidden />
          Move to another vault
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={onDelete}>
          <Trash2Icon aria-hidden />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const ItemName = ({ item }: { item: VaultItem }) => {
  return (
    <span className="flex min-w-0 flex-col">
      <Link to={itemPath(item)} className="truncate font-semibold text-foreground">
        {item.name}
      </Link>
      <span
        className={
          item.kind === 'single'
            ? 'truncate font-mono text-sm text-muted-foreground group-hover:text-foreground group-has-aria-expanded:text-foreground'
            : 'truncate text-sm text-muted-foreground group-hover:text-foreground group-has-aria-expanded:text-foreground'
        }
      >
        {summaryOf(item)}
      </span>
    </span>
  );
};

/**
 * Items in a vault, values masked (PRD §03). A table on wider screens; on
 * phones each item becomes a card, as in the style reference.
 */
export const ItemList = ({
  items,
  onEdit,
  onMove,
  onDelete,
}: {
  items: VaultItem[];
  onEdit: (item: VaultItem) => void;
  onMove: (item: VaultItem) => void;
  onDelete: (item: VaultItem) => void;
}) => {
  return (
    <>
      {/* Tablet and desktop */}
      <div className="hidden overflow-hidden rounded-md border border-divider bg-surface md:block">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Name</TableHead>
              <TableHead className="w-76">Value</TableHead>
              <TableHead className="hidden lg:table-cell">Tags</TableHead>
              <TableHead className="hidden lg:table-cell">Updated</TableHead>
              <TableHead className="w-0">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => {
              const field = listedField(item);
              return (
                <TableRow key={item.id} className="group">
                  <TableCell className="max-w-64">
                    <div className="flex items-center gap-3">
                      <LetterIcon name={item.name} />
                      <ItemName item={item} />
                    </div>
                  </TableCell>
                  <TableCell>
                    {field && (
                      <SecretField
                        label={`${item.name} ${field.label}`}
                        value={field.value}
                        masked={field.hidden}
                        compact
                      />
                    )}
                  </TableCell>
                  <TableCell className="hidden whitespace-normal lg:table-cell">
                    <Tags tags={item.tags} />
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground group-hover:text-foreground group-has-aria-expanded:text-foreground lg:table-cell">
                    {item.updated}
                  </TableCell>
                  <TableCell>
                    <ItemMenu
                      item={item}
                      onEdit={() => onEdit(item)}
                      onMove={() => onMove(item)}
                      onDelete={() => onDelete(item)}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* Phones */}
      <ul className="flex flex-col gap-3 md:hidden">
        {items.map((item) => {
          const field = listedField(item);
          return (
            <li key={item.id} className="rounded-md border border-divider bg-surface p-4">
              <div className="flex items-start gap-3">
                <LetterIcon name={item.name} />
                <span className="flex min-w-0 flex-1">
                  <ItemName item={item} />
                </span>
                <ItemMenu
                  item={item}
                  onEdit={() => onEdit(item)}
                  onMove={() => onMove(item)}
                  onDelete={() => onDelete(item)}
                />
              </div>
              {field && (
                <SecretField
                  label={`${item.name} ${field.label}`}
                  value={field.value}
                  masked={field.hidden}
                  className="mt-3 rounded-md bg-background py-1 pl-3"
                />
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
};
