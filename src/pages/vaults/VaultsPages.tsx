import * as React from 'react';
import {
  ArrowLeftIcon,
  ChevronRightIcon,
  EllipsisIcon,
  FileUpIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { LetterIcon, PageHeader } from '@/layouts/page-header';
import type { VaultItem } from '@/vault/item-service';
import { matchesSearch, useVaultData } from '@/vault/vault-data';
import type { Vault } from '@/vault/vault-service';
import { DeleteItemDialog } from './delete-item';
import { ItemDialog } from './item-dialog';
import { ItemList } from './item-list';
import { DeleteVaultDialog, MoveItemDialog, VaultNameDialog } from './vault-dialogs';

export const sharingLabel = (vault: Vault) =>
  vault.sharedWith === 0 ? 'Only you' : `Shared with ${vault.sharedWith}`;

const itemsLabel = (count: number) => `${count} ${count === 1 ? 'item' : 'items'}`;

export const LoadFailed = () => {
  return (
    <Alert title="Your vaults couldn’t be loaded" variant="danger">
      Check your connection and reload the page.
    </Alert>
  );
};

export const Loading = ({ what }: { what: string }) => {
  return (
    <p role="status" className="text-muted-foreground">
      Loading {what}…
    </p>
  );
};

export const VaultsPage = () => {
  const navigate = useNavigate();
  const { vaults, items, failed } = useVaultData();
  const [creating, setCreating] = React.useState(false);

  const countOf = (vaultId: string) => items?.filter((item) => item.vaultId === vaultId).length;

  return (
    <>
      <PageHeader
        title="Vaults"
        description="Group your items. Share a vault to share everything in it."
        action={
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="secondary">
              <Link to="/import">
                <FileUpIcon aria-hidden />
                Import
              </Link>
            </Button>
            <Button onClick={() => setCreating(true)}>
              <PlusIcon aria-hidden />
              New vault
            </Button>
          </div>
        }
      />

      {failed && <LoadFailed />}
      {!failed && !vaults && <Loading what="vaults" />}
      {vaults && (
        <>
          <ul className="flex flex-col overflow-hidden rounded-md border border-divider bg-surface">
            {vaults.map((vault) => (
              <li key={vault.id} className="border-t border-divider first:border-t-0">
                <Link
                  to={`/vaults/${vault.id}`}
                  className="flex min-h-16 items-center gap-3 px-4 py-3 text-foreground no-underline transition-colors hover:bg-hover"
                >
                  <LetterIcon name={vault.name} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-semibold">{vault.name}</span>
                    <span className="text-sm text-muted-foreground">
                      {itemsLabel(countOf(vault.id) ?? 0)}
                    </span>
                  </span>
                  <Badge variant={vault.sharedWith === 0 ? 'neutral' : 'outline'}>
                    {sharingLabel(vault)}
                  </Badge>
                  <ChevronRightIcon className="size-5 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted-foreground">
            Sample vaults. Changes are kept only until you refresh.
          </p>
        </>
      )}

      <VaultNameDialog
        open={creating}
        onOpenChange={setCreating}
        onSaved={(vault) => navigate(`/vaults/${vault.id}`)}
      />
    </>
  );
};

export const BackToVaults = () => {
  return (
    <Button asChild variant="ghost" className="mb-4 -ml-3 px-3">
      <Link to="/vaults">
        <ArrowLeftIcon aria-hidden />
        All vaults
      </Link>
    </Button>
  );
};

const NoItems = ({ onAdd }: { onAdd: () => void }) => {
  return (
    <Card className="items-center text-center">
      <CardHeader className="w-full justify-items-center">
        <span className="mb-2 inline-flex size-12 items-center justify-center rounded-md bg-raised">
          <PlusIcon className="size-6 text-link" aria-hidden />
        </span>
        <CardTitle>
          <h2>Nothing in this vault yet</h2>
        </CardTitle>
        <CardDescription>
          Add a single value, like an API key, or a group of fields, like a database login.
        </CardDescription>
      </CardHeader>
      <CardFooter>
        <Button onClick={onAdd}>
          <PlusIcon aria-hidden />
          Add item
        </Button>
      </CardFooter>
    </Card>
  );
};

export const VaultNotFound = () => {
  return (
    <>
      <BackToVaults />
      <PageHeader title="Vault not found" />
      <Alert title="This vault doesn’t exist, or you no longer have access to it" variant="warning">
        Go back to your vaults and choose another.
      </Alert>
    </>
  );
};

const VaultMenu = ({
  vault,
  onRename,
  onDelete,
}: {
  vault: Vault;
  onRename: () => void;
  onDelete: () => void;
}) => {
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" aria-label={`More actions for the ${vault.name} vault`}>
          <EllipsisIcon aria-hidden />
          <span aria-hidden>More</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{vault.name}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={onRename}>
          <PencilIcon aria-hidden />
          Rename vault
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/import', { state: { vaultId: vault.id } })}>
          <FileUpIcon aria-hidden />
          Import into this vault
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={onDelete}>
          <Trash2Icon aria-hidden />
          Delete vault
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export const VaultPage = () => {
  const { vaultId } = useParams();
  const navigate = useNavigate();
  const { vaults, items, failed } = useVaultData();
  const [query, setQuery] = React.useState('');
  const [adding, setAdding] = React.useState(false);
  const [editing, setEditing] = React.useState<VaultItem>();
  const [editOpen, setEditOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState<VaultItem>();
  const [moving, setMoving] = React.useState<VaultItem>();
  const [renaming, setRenaming] = React.useState(false);
  const [deletingVault, setDeletingVault] = React.useState(false);

  if (failed || !vaults || !items) {
    return (
      <>
        <BackToVaults />
        {failed ? <LoadFailed /> : <Loading what="vault" />}
      </>
    );
  }

  const vault = vaults.find((candidate) => candidate.id === vaultId);
  if (!vault) return <VaultNotFound />;

  const inVault = items.filter((item) => item.vaultId === vault.id);
  const shown = inVault.filter((item) => matchesSearch(item, query));

  return (
    <>
      <BackToVaults />
      <PageHeader
        title={vault.name}
        description={`${itemsLabel(inVault.length)} · ${sharingLabel(vault)}`}
        action={
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => setAdding(true)}>
              <PlusIcon aria-hidden />
              Add item
            </Button>
            <VaultMenu
              vault={vault}
              onRename={() => setRenaming(true)}
              onDelete={() => setDeletingVault(true)}
            />
          </div>
        }
      />

      {inVault.length === 0 ? (
        <NoItems onAdd={() => setAdding(true)} />
      ) : (
        <div className="flex flex-col gap-4">
          <Field label="Search this vault" hint="Searches names, keys and tags on this device.">
            {(control) => (
              <div className="relative">
                <SearchIcon
                  className="pointer-events-none absolute top-1/2 left-3 size-[1.125rem] -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  autoComplete="off"
                  className="pl-10"
                  {...control}
                />
              </div>
            )}
          </Field>

          <p role="status" className="sr-only">
            {query.trim() ? `${itemsLabel(shown.length)} found` : ''}
          </p>

          {shown.length > 0 ? (
            <ItemList
              items={shown}
              onEdit={(item) => {
                setEditing(item);
                setEditOpen(true);
              }}
              onMove={setMoving}
              onDelete={setDeleting}
            />
          ) : (
            <div className="flex flex-col items-start gap-3 rounded-md border border-divider bg-surface p-6">
              <p>
                Nothing in {vault.name} matches “{query.trim()}”.
              </p>
              <Button variant="secondary" onClick={() => setQuery('')}>
                Clear search
              </Button>
            </div>
          )}
        </div>
      )}

      <ItemDialog vaultId={vault.id} open={adding} onOpenChange={setAdding} />
      <ItemDialog vaultId={vault.id} item={editing} open={editOpen} onOpenChange={setEditOpen} />
      {deleting && (
        <DeleteItemDialog
          item={deleting}
          vaultName={vault.name}
          open
          onOpenChange={(open) => !open && setDeleting(undefined)}
        />
      )}
      {moving && (
        <MoveItemDialog item={moving} open onOpenChange={(open) => !open && setMoving(undefined)} />
      )}
      <VaultNameDialog vault={vault} open={renaming} onOpenChange={setRenaming} />
      <DeleteVaultDialog
        vault={vault}
        itemCount={inVault.length}
        isLastVault={vaults.length === 1}
        open={deletingVault}
        onOpenChange={setDeletingVault}
        onDeleted={() => navigate('/vaults', { replace: true })}
      />
    </>
  );
};
