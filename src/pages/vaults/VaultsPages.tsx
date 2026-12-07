import * as React from 'react';
import { ArrowLeftIcon, ChevronRightIcon, PlusIcon } from 'lucide-react';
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

const sharingLabel = (vault: SampleVault) =>
  vault.sharedWith === 0 ? 'Only you' : `Shared with ${vault.sharedWith}`;

const itemsLabel = (count: number) => `${count} ${count === 1 ? 'item' : 'items'}`;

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
                <span className="text-sm text-muted-foreground">{itemsLabel(vault.itemCount)}</span>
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

const BackToVaults = () => {
  return (
    <Button asChild variant="ghost" className="mb-4 -ml-3 px-3">
      <Link to="/vaults">
        <ArrowLeftIcon aria-hidden />
        All vaults
      </Link>
    </Button>
  );
};

export const VaultPage = () => {
  const { vaultId } = useParams();
  const vault = sampleVaults.find((candidate) => candidate.id === vaultId);

  if (!vault) {
    return (
      <>
        <BackToVaults />
        <PageHeader title="Vault not found" />
        <Alert
          title="This vault doesn’t exist, or you no longer have access to it"
          variant="warning"
        >
          Go back to your vaults and choose another.
        </Alert>
      </>
    );
  }

  return (
    <>
      <BackToVaults />
      <PageHeader
        title={vault.name}
        description={`${itemsLabel(vault.itemCount)} · ${sharingLabel(vault)}`}
      />
      <Card className="items-center text-center">
        <CardHeader className="w-full justify-items-center">
          <span className="mb-2 inline-flex size-12 items-center justify-center rounded-md bg-raised">
            <PlusIcon className="size-6 text-link" aria-hidden />
          </span>
          <CardTitle>
            <h2>No items to show yet</h2>
          </CardTitle>
          <CardDescription>
            Adding, finding, revealing and copying items is the next part to be built.
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <Button disabled>
            <PlusIcon aria-hidden />
            Add item
          </Button>
        </CardFooter>
      </Card>
    </>
  );
};
