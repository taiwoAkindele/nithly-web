import * as React from 'react';
import { LinkIcon, PlusIcon, UnlinkIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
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
import { ItemForm } from '@/pages/vaults/item-dialog';
import { useConnectedRecords } from './connected-records';
import {
  canLinkRecords,
  credentialRef,
  linkIncludes,
  matchesQuery,
  recordKey,
  recordLabels,
  recordPath,
  relatedRef,
  type RecordRef,
} from './model';
import { RecordForm } from './record-form';
import { recordErrorMessages, recordService } from './record-service';

const kinds = ['document', 'asset', 'credential', 'secure-note', 'instruction'] as const;
const InstructionForm = React.lazy(() => import('@/pages/preparation/InstructionForm'));

const LinkPicker = ({ source, finish }: { source: RecordRef; finish: () => void }) => {
  const { catalog, data } = useConnectedRecords();
  const notify = useToast();
  const [createKind, setCreateKind] = React.useState<(typeof kinds)[number]>();
  const [retry, setRetry] = React.useState<RecordRef>();
  const [query, setQuery] = React.useState('');
  const [selected, setSelected] = React.useState(() => new Map<string, RecordRef>());
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const linked = data.links
    .filter((link) => linkIncludes(link, source))
    .map((link) => recordKey(relatedRef(link, source)));
  const linkedKeys = new Set(linked);
  const candidates = [...catalog.values()].filter(
    ({ ref, searchText }) =>
      canLinkRecords(source, ref) &&
      !linkedKeys.has(recordKey(ref)) &&
      matchesQuery(searchText, query),
  );
  const createdAndLinked = () => {
    notify({ title: 'Record created and linked', variant: 'success' });
    setRetry(undefined);
    setError('');
    if (selected.size) setCreateKind(undefined);
    else finish();
  };

  const linkCreatedRecord = async (target: RecordRef) => {
    setBusy(true);
    setError('');
    const result = await recordService.link(source, target);
    setBusy(false);
    if (!result.ok) {
      setRetry(target);
      setCreateKind(undefined);
      setError(`The record was saved. It couldn’t be linked. ${recordErrorMessages[result.error]}`);
      return;
    }
    createdAndLinked();
  };

  const changeSelection = (ref: RecordRef, checked: boolean) => {
    setSelected((current) => {
      const next = new Map(current);
      const key = recordKey(ref);
      if (checked) next.set(key, ref);
      else next.delete(key);
      return next;
    });
  };

  const linkSelected = async () => {
    setBusy(true);
    setError('');
    const result = await recordService.linkMany(source, [...selected.values()]);
    setBusy(false);
    if (!result.ok) {
      setSelected(
        (current) => new Map([...current].filter(([, ref]) => recordService.hasRecord(ref))),
      );
      setError(recordErrorMessages[result.error]);
      return;
    }
    notify({ title: selected.size === 1 ? 'Record linked' : 'Records linked', variant: 'success' });
    finish();
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {createKind
            ? `Create and link a ${recordLabels[createKind].toLocaleLowerCase()}`
            : 'Link records'}
        </DialogTitle>
        <DialogDescription>
          {createKind
            ? 'The new record will be saved in this vault.'
            : 'Select records from this vault or create and link a new one.'}
        </DialogDescription>
      </DialogHeader>
      {createKind === 'credential' || createKind === 'secure-note' ? (
        <ItemForm
          vaultId={source.vaultId}
          item={undefined}
          {...(createKind === 'secure-note' ? { initialTemplate: 'secure-note' as const } : {})}
          onBack={() => setCreateKind(undefined)}
          onSaved={(item) => {
            void linkCreatedRecord(credentialRef(item));
          }}
          close={() => undefined}
        />
      ) : createKind === 'instruction' ? (
        <React.Suspense fallback={<p role="status">Loading instruction form…</p>}>
          <InstructionForm
            linkTo={source}
            onCancel={() => setCreateKind(undefined)}
            onSaved={createdAndLinked}
          />
        </React.Suspense>
      ) : createKind ? (
        <RecordForm
          kind={createKind}
          linkTo={source}
          onCancel={() => setCreateKind(undefined)}
          onSaved={createdAndLinked}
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
                  void linkCreatedRecord(retry);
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
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-hover has-checked:bg-hover">
                    <input
                      type="checkbox"
                      checked={selected.has(recordKey(ref))}
                      disabled={busy}
                      onChange={(event) => changeSelection(ref, event.target.checked)}
                      className="size-4 shrink-0 accent-primary"
                    />
                    <span className="min-w-0 flex-1 wrap-anywhere">{name}</span>
                    <span className="max-w-28 text-right text-sm text-muted-foreground">
                      {recordLabels[presentation]}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No matching records available to link.</p>
          )}
          {!retry && (
            <div className="flex flex-wrap gap-2 border-t border-divider pt-4">
              {kinds
                .filter((kind) => kind !== 'instruction' || source.kind !== 'instruction')
                .map((kind) => (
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
          <DialogFooter>
            <Button variant="secondary" onClick={finish} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={() => void linkSelected()} disabled={busy || !selected.size}>
              {selected.size
                ? `Link ${selected.size} ${selected.size === 1 ? 'record' : 'records'}`
                : 'Link selected'}
            </Button>
          </DialogFooter>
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
              <PlusIcon aria-hidden /> Link records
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
