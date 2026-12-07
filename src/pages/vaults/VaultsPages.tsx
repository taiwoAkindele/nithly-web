import * as React from 'react';
import { ArrowLeftIcon, ChevronRightIcon, PlusIcon, SearchIcon } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { LetterIcon, PageHeader } from '@/layouts/page-header';
import { sampleVaults, type SampleVault } from '@/sample/workspace';
import type { VaultItem } from '@/vault/item-service';
import { matchesSearch, useItems } from '@/vault/items';
import { DeleteItemDialog } from './delete-item';
import { ItemDialog } from './item-dialog';
import { ItemList } from './item-list';

export const sharingLabel = (vault: SampleVault) =>
  vault.sharedWith === 0 ? 'Only you' : `Shared with ${vault.sharedWith}`;

const itemsLabel = (count: number) => `${count} ${count === 1 ? 'item' : 'items'}`;

/** How many items each vault holds, once the items have loaded. */
const useItemCounts = () => {
  const { items } = useItems();
  return (vaultId: string) => items?.filter((item) => item.vaultId === vaultId).length;
};

const LoadFailed = () => {
  return (
    <Alert title="Your items couldn’t be loaded" variant="danger">
      Check your connection and reload the page.
    </Alert>
  );
};

const NewVaultDialog = () => {
  const notify = useToast();
  const [open, setOpen] = React.useState(false);
  const [error, setError] = React.useState<string>();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = new FormData(event.currentTarget).get('vaultName');

    if (typeof name !== 'string' || !name.trim()) {
      setError('Give the vault a name.');
      return;
    }
    setError(undefined);
    setOpen(false);
    notify({
      title: 'Vault created',
      description: 'Sample only. Nothing was stored.',
      variant: 'success',
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <PlusIcon aria-hidden />
          New vault
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New vault</DialogTitle>
          <DialogDescription>
            The name is encrypted on this device, like everything you put in it.
          </DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Name" error={error}>
            {(control) => <Input name="vaultName" placeholder="e.g. Home" {...control} />}
          </Field>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button type="submit">Create vault</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export const VaultsPage = () => {
  const countOf = useItemCounts();

  return (
    <>
      <PageHeader
        title="Vaults"
        description="Group your items. Share a vault to share everything in it."
        action={<NewVaultDialog />}
      />
      <ul className="flex flex-col overflow-hidden rounded-md border border-divider bg-surface">
        {sampleVaults.map((vault) => (
          <li key={vault.id} className="border-t border-divider first:border-t-0">
            <Link
              to={`/vaults/${vault.id}`}
              className="flex min-h-16 items-center gap-3 px-4 py-3 text-foreground no-underline transition-colors hover:bg-hover"
            >
              <LetterIcon name={vault.name} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold">{vault.name}</span>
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
      <p className="mt-3 text-sm text-muted-foreground">Sample vaults.</p>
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

export const VaultPage = () => {
  const { vaultId } = useParams();
  const vault = sampleVaults.find((candidate) => candidate.id === vaultId);
  const { items, failed } = useItems();
  const [query, setQuery] = React.useState('');
  const [adding, setAdding] = React.useState(false);
  const [editing, setEditing] = React.useState<VaultItem>();
  const [editOpen, setEditOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState<VaultItem>();

  if (!vault) return <VaultNotFound />;

  const inVault = items?.filter((item) => item.vaultId === vault.id);
  const shown = inVault?.filter((item) => matchesSearch(item, query));

  return (
    <>
      <BackToVaults />
      <PageHeader
        title={vault.name}
        description={`${inVault ? `${itemsLabel(inVault.length)} · ` : ''}${sharingLabel(vault)}`}
        action={
          <Button onClick={() => setAdding(true)}>
            <PlusIcon aria-hidden />
            Add item
          </Button>
        }
      />

      {failed && <LoadFailed />}
      {!failed && !inVault && (
        <p role="status" className="text-muted-foreground">
          Loading items…
        </p>
      )}
      {inVault?.length === 0 && <NoItems onAdd={() => setAdding(true)} />}

      {inVault && inVault.length > 0 && shown && (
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
    </>
  );
};
