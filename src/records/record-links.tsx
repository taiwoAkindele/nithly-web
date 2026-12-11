import * as React from 'react';
import { LinkIcon, PlusIcon, UnlinkIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { ItemForm } from '@/pages/vaults/item-dialog';
import { useConnectedRecords } from './connected-records';
import {
  credentialRef,
  linkIncludes,
  matchesQuery,
  recordKey,
  recordLabels,
  recordPath,
  relatedRef,
  sameRecord,
  type RecordKind,
  type RecordRef,
} from './model';
import { RecordForm } from './record-form';
import { recordErrorMessages, recordService } from './record-service';

const kinds = ['document', 'asset', 'credential', 'secure-note'] satisfies (
  RecordKind | 'secure-note'
)[];

const LinkPicker = ({ source, finish }: { source: RecordRef; finish: () => void }) => {
  const { catalog, data } = useConnectedRecords();
  const notify = useToast();
  const [createKind, setCreateKind] = React.useState<RecordKind | 'secure-note'>();
  const [retry, setRetry] = React.useState<RecordRef>();
  const [query, setQuery] = React.useState('');
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const linked = data.links
    .filter((link) => linkIncludes(link, source))
    .map((link) => relatedRef(link, source));
  const candidates = [...catalog.values()].filter(
    ({ ref, searchText }) =>
      ref.vaultId === source.vaultId &&
      !sameRecord(source, ref) &&
      !linked.some((target) => sameRecord(target, ref)) &&
      matchesQuery(searchText, query),
  );

  const addLink = async (target: RecordRef, created = false) => {
    setBusy(true);
    setError('');
    const result = await recordService.link(source, target);
    setBusy(false);
    if (!result.ok) {
      if (created) setRetry(target);
      setCreateKind(undefined);
      setError(
        created
          ? `The credential was saved. It couldn’t be linked. ${recordErrorMessages[result.error]}`
          : recordErrorMessages[result.error],
      );
      return;
    }
    notify({ title: 'Records linked', variant: 'success' });
    finish();
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {createKind
            ? `Create and link a ${recordLabels[createKind].toLocaleLowerCase()}`
            : 'Link a record'}
        </DialogTitle>
        <DialogDescription>
          {createKind
            ? 'The new record will be saved in this vault.'
            : 'Choose an existing record from this vault or create a new one.'}
        </DialogDescription>
      </DialogHeader>
      {createKind === 'credential' || createKind === 'secure-note' ? (
        <ItemForm
          vaultId={source.vaultId}
          item={undefined}
          {...(createKind === 'secure-note' ? { initialTemplate: 'secure-note' as const } : {})}
          onBack={() => setCreateKind(undefined)}
          onSaved={(item) => {
            void addLink(credentialRef(item), true);
          }}
          close={() => undefined}
        />
      ) : createKind ? (
        <RecordForm
          kind={createKind}
          linkTo={source}
          onCancel={() => setCreateKind(undefined)}
          onSaved={() => {
            notify({ title: 'Record created and linked', variant: 'success' });
            finish();
          }}
        />
      ) : (
        <>
          {error && (
            <Alert title="Records couldn’t be linked" variant="danger">
              {error}
            </Alert>
          )}
          {retry && (
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={busy}
                onClick={() => {
                  void addLink(retry, true);
                }}
              >
                Retry link
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setRetry(undefined);
                  setError('');
                }}
              >
                Choose another record
              </Button>
            </div>
          )}
          <Field label="Find an existing record">
            {(control) => (
              <Input
                {...control}
                type="search"
                autoComplete="off"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            )}
          </Field>
          {candidates.length ? (
            <ul
              aria-label="Available records"
              className="max-h-56 divide-y divide-divider overflow-y-auto rounded-md border border-input"
            >
              {candidates.map(({ ref, name, presentation }) => (
                <li key={recordKey(ref)}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void addLink(ref);
                    }}
                    className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left hover:bg-hover"
                  >
                    <span className="min-w-0 break-words">{name}</span>
                    <span className="shrink-0 text-sm text-muted-foreground">
                      {recordLabels[presentation]}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No matching records available to link.</p>
          )}
          {!retry && (
            <div className="flex flex-wrap gap-2 border-t border-divider pt-4">
              {kinds.map((kind) => (
                <Button
                  key={kind}
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setCreateKind(kind)}
                >
                  <PlusIcon aria-hidden />
                  {`New ${recordLabels[kind].toLocaleLowerCase()}`}
                </Button>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
};

export const RecordLinks = ({ source }: { source: RecordRef }) => {
  const { data, catalog } = useConnectedRecords();
  const notify = useToast();
  const [open, setOpen] = React.useState(false);
  const labelId = React.useId();
  const records = data.links
    .filter((link) => linkIncludes(link, source))
    .map((link) => catalog.get(recordKey(relatedRef(link, source))))
    .filter((record) => record !== undefined);

  const unlink = async (target: RecordRef) => {
    const result = await recordService.unlink(source, target);
    notify(
      result.ok
        ? { title: 'Link removed', variant: 'success' }
        : {
            title: 'Link couldn’t be removed',
            description: recordErrorMessages[result.error],
            variant: 'danger',
          },
    );
  };

  return (
    <section aria-labelledby={labelId} className="rounded-md border border-divider bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <LinkIcon className="size-5 text-link" aria-hidden />
          <h2 id={labelId} className="font-semibold">
            Linked records
          </h2>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button variant="secondary">
              <PlusIcon aria-hidden /> Link a record
            </Button>
          </DialogTrigger>
          <DialogContent>
            {open && <LinkPicker source={source} finish={() => setOpen(false)} />}
          </DialogContent>
        </Dialog>
      </div>
      {records.length ? (
        <ul className="divide-y divide-divider border-t border-divider">
          {records.map(({ ref, name, presentation }) => (
            <li
              key={recordKey(ref)}
              className="flex items-center justify-between gap-3 px-4 py-2 sm:px-5"
            >
              <div className="min-w-0">
                <Link className="break-words font-medium" to={recordPath(ref)}>
                  {name}
                </Link>
                <p className="text-sm text-muted-foreground">{recordLabels[presentation]}</p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Unlink ${name}`}
                onClick={() => {
                  void unlink(ref);
                }}
              >
                <UnlinkIcon aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 pb-4 text-sm text-muted-foreground sm:px-5 sm:pb-5">
          No linked records yet.
        </p>
      )}
    </section>
  );
};
