import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useFetcher, useRevalidator } from 'react-router';
import type { z } from 'zod';
import { createApiKey, type apiKeyList, type apiKeyView } from '@/api/contracts/contracts';
import { formFailure } from '@/api/transport';
import { RequestError } from '@/app/layout';
import { CopyField } from '@/components/copy-field';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { websitesApi } from './api';
import { formatDate, useFeedback } from './website-shared';
import type { manageWebsite } from './website-page';

type KeyView = z.infer<typeof apiKeyView>;
type Scope = { orgId: string; websiteId: string };
type LoadResult = { list: z.infer<typeof apiKeyList> } | { error: ReturnType<typeof formFailure> };

const CreateKey = ({ orgId, websiteId }: Scope) => {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [secret, setSecret] = useState<string>();
  const [error, setError] = useState<ReturnType<typeof formFailure>>();
  const [nameError, setNameError] = useState<string>();
  const operation = useRef<AbortController | null>(null);
  const { revalidate } = useRevalidator();
  useEffect(() => () => operation.current?.abort(), []);

  const changeOpen = (next: boolean) => {
    if (operation.current) return;
    setOpen(next);
    if (!next) {
      setSecret(undefined);
      setError(undefined);
      setNameError(undefined);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (operation.current) return;
    const fields = new FormData(event.currentTarget);
    const input = createApiKey.safeParse({
      name: fields.get('name'),
      environment: fields.get('environment'),
    });
    if (!input.success) {
      setNameError('Enter a name between 1 and 60 characters.');
      return;
    }
    setNameError(undefined);
    setError(undefined);
    const controller = new AbortController();
    operation.current = controller;
    setPending(true);
    try {
      const created = await websitesApi.createApiKey(
        orgId,
        websiteId,
        input.data,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setSecret(created.secret);
      void revalidate();
    } catch (cause) {
      if (!controller.signal.aborted) setError(formFailure(cause));
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button size="sm">Create API key</Button>
      </DialogTrigger>
      <DialogContent showCloseButton={!pending}>
        <DialogHeader>
          <DialogTitle>{secret ? 'API key created' : 'Create API key'}</DialogTitle>
          <DialogDescription>
            {secret
              ? 'Copy this key now. You won’t see it again.'
              : 'Choose which environment this key can send responses to.'}
          </DialogDescription>
        </DialogHeader>
        {secret ? (
          <>
            <CopyField label="API key" value={secret} />
            <DialogFooter>
              <DialogClose asChild>
                <Button>Done</Button>
              </DialogClose>
            </DialogFooter>
          </>
        ) : (
          <form className="space-y-4" onSubmit={submit}>
            {error && <RequestError {...error} />}
            <Field
              label="Name"
              hint="For example, CRM integration. Don’t include personal details."
              error={nameError}
              announceError
            >
              {(control) => (
                <Input {...control} name="name" required maxLength={60} disabled={pending} />
              )}
            </Field>
            <fieldset disabled={pending} className="space-y-2">
              <legend className="mb-2 text-sm font-medium">Environment</legend>
              <label className="flex items-center gap-2">
                <input type="radio" name="environment" value="development" defaultChecked /> Test
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="environment" value="production" /> Live
              </label>
            </fieldset>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="secondary" disabled={pending}>
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" disabled={pending}>
                {pending ? 'Creating…' : 'Create API key'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
};

const KeysTable = ({ keys, onRevoke }: { keys: KeyView[]; onRevoke?: (key: KeyView) => void }) => (
  <Table
    aria-label={onRevoke ? 'Active API keys' : 'Revoked API keys'}
    containerProps={{
      role: 'region',
      'aria-label': onRevoke ? 'Active key list' : 'Revoked key list',
      tabIndex: 0,
    }}
  >
    <TableHeader>
      <TableRow>
        <TableHead>Name</TableHead>
        <TableHead>Key</TableHead>
        <TableHead>Environment</TableHead>
        <TableHead>Created</TableHead>
        <TableHead>Last used</TableHead>
        <TableHead>{onRevoke ? <span className="sr-only">Actions</span> : 'Revoked'}</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      {keys.map((key) => (
        <TableRow key={key.id}>
          <TableCell className="whitespace-normal wrap-anywhere font-medium">{key.name}</TableCell>
          <TableCell>
            <code>{key.prefix}…</code>
          </TableCell>
          <TableCell>{key.environment === 'production' ? 'Live' : 'Test'}</TableCell>
          <TableCell>
            {formatDate(key.createdAt)}
            <div className="text-muted-foreground">
              {key.createdBy ? (key.createdBy.name ?? 'Workspace member') : 'Former member'}
            </div>
          </TableCell>
          <TableCell>{key.lastUsedAt ? formatDate(key.lastUsedAt) : 'Never'}</TableCell>
          <TableCell>
            {onRevoke && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onRevoke(key)}
                aria-label={`Revoke ${key.name}`}
              >
                Revoke
              </Button>
            )}
            {key.revokedAt && formatDate(key.revokedAt)}
          </TableCell>
        </TableRow>
      ))}
    </TableBody>
  </Table>
);

export const ApiKeysSection = ({
  orgId,
  websiteId,
  active,
  result,
}: Scope & { active: boolean; result: LoadResult }) => {
  const [revoking, setRevoking] = useState<KeyView>();
  const revoke = useFetcher<typeof manageWebsite>();
  const { revalidate, state } = useRevalidator();
  const busy = revoke.state !== 'idle';
  useFeedback(revoke, { onDone: () => setRevoking(undefined), inlineErrors: true });

  return (
    <section aria-labelledby="api-keys" className="min-w-0">
      <h2 id="api-keys" className="text-lg font-semibold">
        API keys
      </h2>
      <div className="mt-3 space-y-4 border-y border-divider py-4">
        {active ? (
          <CreateKey orgId={orgId} websiteId={websiteId} />
        ) : (
          <p className="text-sm text-muted-foreground">
            This website’s keys were revoked when it was archived. Restore the website to create new
            keys.
          </p>
        )}
        {'error' in result ? (
          <>
            <RequestError {...result.error} />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={state !== 'idle'}
              onClick={() => void revalidate()}
            >
              Retry
            </Button>
          </>
        ) : (
          <>
            {result.list.active.length > 0 ? (
              <KeysTable keys={result.list.active} onRevoke={setRevoking} />
            ) : (
              <p className="text-sm text-muted-foreground">
                {active
                  ? 'No API keys yet. Create one to send responses from your own server.'
                  : 'No active API keys.'}
              </p>
            )}
            {result.list.revoked.length > 0 && (
              <details>
                <summary className="cursor-pointer text-sm font-medium">Revoked keys</summary>
                <KeysTable keys={result.list.revoked} />
              </details>
            )}
          </>
        )}
      </div>
      <AlertDialog
        open={Boolean(revoking)}
        onOpenChange={(open) => {
          if (!open && !busy) setRevoking(undefined);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke API key?</AlertDialogTitle>
            <AlertDialogDescription>
              Anything using <strong>{revoking?.name}</strong> will stop sending responses straight
              away. This can’t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {revoke.data?.error && revoke.formData === undefined && (
            <RequestError {...revoke.data.error} />
          )}
          <revoke.Form method="post">
            <input type="hidden" name="intent" value="revoke-api-key" />
            <input type="hidden" name="keyId" value={revoking?.id ?? ''} />
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>Go back</AlertDialogCancel>
              <Button type="submit" variant="destructive" disabled={busy}>
                {busy ? 'Revoking…' : 'Revoke key'}
              </Button>
            </AlertDialogFooter>
          </revoke.Form>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
};
