import { ImpactNotice } from '@/sharing/impact-notice';
import { useWorkspace } from '@/accounts/workspace-provider';
import { useCommercialAccount } from '@/billing/use-commercial-account';
import * as React from 'react';
import { FileUpIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { parseTags, recordPath, type DocumentRef } from '@/records/model';
import { useVaultData } from '@/vault/vault-data';
import type { AttachmentScope } from './attachment-service';
import {
  attachmentAccept,
  attachmentErrors,
  documentNameForFile,
  formatBytes,
  validateFile,
  type AttachmentError,
  type FileSelection,
  type Replacement,
  type UploadProgress,
  type UploadReceipt,
  type UploadTarget,
} from './model';

const ContextualPlanDialog = React.lazy(async () => ({
  default: (await import('@/pages/account/PlanPage')).ContextualPlanDialog,
}));

type Mode =
  | { kind: 'create' }
  | { kind: 'attach'; document: DocumentRef }
  | { kind: 'replace'; document: DocumentRef; replacement: Replacement };

type Status =
  | { phase: 'ready' }
  | UploadProgress
  | { phase: 'failed'; error: AttachmentError }
  | { phase: 'cancelled' }
  | { phase: 'complete'; receipt: UploadReceipt };

type Row = {
  id: string;
  file: FileSelection;
  title: string;
  category: string | undefined;
  status: Status;
};

const examples: readonly FileSelection[] = [
  {
    name: 'Sample insurance certificate.pdf',
    size: 312_000,
    type: 'application/pdf',
    lastModified: 0,
  },
  { name: 'Sample supporting receipt.png', size: 480_000, type: 'image/png', lastModified: 0 },
  {
    name: 'Sample notes (retry example).txt',
    size: 640,
    type: 'text/plain',
    lastModified: 0,
    failFirstAttempt: true,
  },
];

const isPending = (status: Status) =>
  status.phase === 'queued' || status.phase === 'uploading' || status.phase === 'finalizing';

const statusText = (status: Status) => {
  switch (status.phase) {
    case 'ready':
      return 'Ready';
    case 'queued':
      return 'Waiting';
    case 'uploading':
      return `Uploading · ${status.percent}%`;
    case 'finalizing':
      return 'Finishing';
    case 'complete':
      return 'Complete';
    case 'cancelled':
      return 'Cancelled';
    case 'failed':
      return attachmentErrors[status.error];
  }
};

const mayRetry = (status: Status) =>
  status.phase === 'cancelled' ||
  (status.phase === 'failed' && ['transfer', 'quota', 'invalid'].includes(status.error));

const sameSelection = (left: FileSelection, right: FileSelection) =>
  left.name === right.name && left.size === right.size && left.lastModified === right.lastModified;

export default function UploadQueue({ scope, mode }: { scope: AttachmentScope; mode: Mode }) {
  const { impact: sharingImpact, accountId } = useWorkspace();
  useCommercialAccount(accountId);
  const { vaults = [] } = useVaultData();
  const [rows, setRows] = React.useState<Row[]>([]);
  const [vaultId, setVaultId] = React.useState(vaults[0]?.id ?? '');
  const [category, setCategory] = React.useState('');
  const [tags, setTags] = React.useState('');
  const [confirmed, setConfirmed] = React.useState<string>();
  const [notice, setNotice] = React.useState('');
  const [dragging, setDragging] = React.useState(false);
  const [announced, setAnnounced] = React.useState('');
  const attempts = React.useRef(new Map<string, AbortController>());
  const quota = scope.quota();
  const isReplacement = mode.kind === 'replace';
  const oldest = isReplacement ? mode.replacement.removeVersion : undefined;
  const affected =
    mode.kind === 'replace'
      ? sharingImpact([
          {
            ...mode.document,
            versions:
              scope
                .list(mode.document)
                ?.attachments.find(({ id }) => id === mode.replacement.attachmentId)
                ?.versions.map(({ id }) => id) ?? [],
          },
        ])
      : { token: '', shares: [] };
  const needsApproval = Boolean(oldest || affected.token);
  const approval = [oldest?.id ?? '', affected.token].join('|');
  const approved = !needsApproval || confirmed === approval;
  const capacity = isReplacement ? 1 : scope.limits.batchFiles;
  const pending = rows.filter((row) => isPending(row.status)).length;
  const quotaBlocked = rows.some(
    ({ status }) => status.phase === 'failed' && status.error === 'quota',
  );
  const ready = rows.filter(({ status }) => status.phase === 'ready');
  const finished = rows.filter(({ status }) =>
    ['complete', 'failed', 'cancelled'].includes(status.phase),
  ).length;
  const completed = rows.filter(({ status }) => status.phase === 'complete').length;
  const attempted = rows.some(
    ({ status }) =>
      'percent' in status || status.phase === 'complete' || status.phase === 'cancelled',
  );
  const canStart = mode.kind !== 'create' || Boolean(vaultId);

  React.useLayoutEffect(() => {
    const current = attempts.current;
    return () => {
      for (const controller of current.values()) controller.abort();
      current.clear();
    };
  }, []);

  const addFiles = (files: readonly FileSelection[]) => {
    const remaining = capacity - rows.length;
    setNotice(
      files.length > remaining
        ? `This selection has room for ${remaining} more ${remaining === 1 ? 'file' : 'files'}.`
        : '',
    );
    const added = files.slice(0, remaining).map((file): Row => {
      const error = validateFile(file, scope.limits.fileBytes);
      return {
        id: crypto.randomUUID(),
        file,
        title: documentNameForFile(file.name),
        category: undefined,
        status: error ? { phase: 'failed', error } : { phase: 'ready' },
      };
    });
    setRows((current) => [...current, ...added]);
    if (added.length)
      setAnnounced(
        `${added.length} ${added.length === 1 ? 'file' : 'files'} added to the selection.`,
      );
  };

  const fromFileList = (files: FileList) =>
    addFiles(
      Array.from(files, ({ name, size, type, lastModified }) => ({
        name,
        size,
        type,
        lastModified,
      })),
    );

  const change = (id: string, patch: Partial<Pick<Row, 'status' | 'title' | 'category'>>) =>
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  const start = (row: Row) => {
    if (attempts.current.has(row.id) || !canStart || !approved) return;
    const target: UploadTarget =
      mode.kind === 'create'
        ? {
            kind: 'create',
            draft: {
              kind: 'document',
              vaultId,
              name: row.title,
              category: (row.category ?? category).trim(),
              tags: parseTags(tags),
            },
          }
        : mode.kind === 'attach'
          ? mode
          : {
              kind: 'replace',
              document: mode.document,
              attachmentId: mode.replacement.attachmentId,
              expectedVersionId: mode.replacement.expectedVersionId,
              ...(oldest ? { confirmedRemoval: oldest.id } : {}),
              ...(affected.token ? { confirmedSharing: affected.token } : {}),
            };
    const controller = new AbortController();
    attempts.current.set(row.id, controller);
    void scope
      .transfer({ id: row.id, file: row.file, target }, controller.signal, (status) => {
        change(row.id, { status });
      })
      .then((result) => {
        if (attempts.current.get(row.id) !== controller) return;
        attempts.current.delete(row.id);
        if (scope.signal.aborted) return;
        const status: Status = result.ok
          ? { phase: 'complete', receipt: result.value }
          : result.error === 'cancelled'
            ? { phase: 'cancelled' }
            : { phase: 'failed', error: result.error };
        change(row.id, { status });
        setAnnounced(`${row.file.name}. ${statusText(status)}`);
      });
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Demo only. Transfers use sample content. You can select{' '}
        {capacity === 1 ? 'one replacement file' : `up to ${capacity} files`} of{' '}
        {formatBytes(scope.limits.fileBytes)} each.
      </p>
      {quota && (
        <p className="text-sm text-muted-foreground">
          Demo storage · {formatBytes(quota.used)} of {formatBytes(quota.limit)} used ·{' '}
          {formatBytes(quota.available)} available
          {quota.reserved > 0 ? ` · ${formatBytes(quota.reserved)} reserved` : ''}
        </p>
      )}
      {quota && (quotaBlocked || quota.band === 'at' || quota.band === 'over') && (
        <Alert
          title={quotaBlocked ? 'This upload needs more storage' : 'Your storage allowance is full'}
          variant="warning"
        >
          <p>
            Remove attachments you no longer need in Documents, choose a file that fits, or review
            plans. You can retry a failed upload when space is available.
          </p>
          <div className="mt-2">
            <React.Suspense fallback={<p role="status">Loading plan options…</p>}>
              <ContextualPlanDialog />
            </React.Suspense>
          </div>
        </Alert>
      )}
      {mode.kind === 'create' && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Vault">
            {(control) => (
              <select
                {...control}
                value={vaultId}
                onChange={(event) => setVaultId(event.target.value)}
                className="min-h-11 w-full rounded-md border border-input bg-surface px-3"
              >
                {vaults.map((vault) => (
                  <option key={vault.id} value={vault.id}>
                    {vault.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Common category (optional)">
            {(control) => (
              <Input
                {...control}
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              />
            )}
          </Field>
          <Field label="Common tags (optional)" hint="Separate tags with commas.">
            {(control) => (
              <Input {...control} value={tags} onChange={(event) => setTags(event.target.value)} />
            )}
          </Field>
        </div>
      )}

      <ImpactNotice
        impact={affected}
        message="Recipients keep access to a shared version while it is retained. If this replacement removes a shared version, recipients can no longer open it."
      />
      {needsApproval && completed === 0 && (
        <Alert
          title={oldest ? 'Version ' + oldest.number + ' will be removed' : 'Confirm replacement'}
          variant="warning"
        >
          <label className="mt-2 flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-1 size-4 accent-primary"
              checked={approved}
              disabled={pending > 0 || completed > 0}
              onChange={(event) => setConfirmed(event.target.checked ? approval : undefined)}
            />
            {oldest
              ? 'Remove version ' + oldest.number + ' after the replacement succeeds.'
              : 'Confirm the effect on these shares.'}
          </label>
        </Alert>
      )}

      {rows.length < capacity && (
        <div
          className={cn(
            'grid min-w-0 gap-3 rounded-md border border-dashed border-input p-4',
            dragging && 'bg-hover',
          )}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(event) => {
            if (
              !(event.relatedTarget instanceof Node) ||
              !event.currentTarget.contains(event.relatedTarget)
            )
              setDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            fromFileList(event.dataTransfer.files);
          }}
        >
          <Field
            label={isReplacement ? 'Choose replacement file' : 'Choose files'}
            hint="You can also drop files here."
          >
            {(control) => (
              <Input
                {...control}
                className="h-auto min-h-11 max-w-full py-2 file:mr-2 file:font-semibold"
                type="file"
                accept={attachmentAccept}
                multiple={!isReplacement}
                onChange={(event) => {
                  if (event.target.files) fromFileList(event.target.files);
                  event.target.value = '';
                }}
              />
            )}
          </Field>
          <Button
            variant="secondary"
            className="justify-self-start"
            onClick={() => addFiles(isReplacement ? examples.slice(0, 1) : examples)}
          >
            <FileUpIcon aria-hidden /> {isReplacement ? 'Use a sample file' : 'Use sample files'}
          </Button>
        </div>
      )}
      {notice && (
        <Alert title="Batch limit reached" variant="warning">
          {notice}
        </Alert>
      )}
      {rows.length > 0 && (
        <>
          <ul
            aria-label="Selected files"
            className="divide-y divide-divider rounded-md border border-divider px-3 sm:px-4"
          >
            {rows.map((row) => {
              const { status, file } = row;
              const editable = status.phase === 'ready' || mayRetry(status);
              return (
                <li key={row.id} className="space-y-3 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="wrap-anywhere font-medium">{file.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {formatBytes(file.size)} · {statusText(status)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {isPending(status) && (
                        <Button
                          variant="ghost"
                          aria-label={`Cancel ${file.name}`}
                          onClick={() => attempts.current.get(row.id)?.abort()}
                        >
                          Cancel
                        </Button>
                      )}
                      {mayRetry(status) && (
                        <Button
                          variant="secondary"
                          aria-label={`Retry ${file.name}`}
                          disabled={!canStart || !approved}
                          onClick={() => start(row)}
                        >
                          Retry
                        </Button>
                      )}
                      {!isPending(status) && status.phase !== 'complete' && (
                        <Button
                          variant="ghost"
                          aria-label={`Remove ${file.name} from selection`}
                          onClick={() => {
                            setRows((current) => current.filter(({ id }) => id !== row.id));
                            setNotice('');
                          }}
                        >
                          Remove
                        </Button>
                      )}
                      {mode.kind === 'create' && status.phase === 'complete' && (
                        <Button asChild variant="ghost">
                          <Link to={recordPath(status.receipt.document)}>Open document</Link>
                        </Button>
                      )}
                    </div>
                  </div>
                  {rows.some((other) => other.id !== row.id && sameSelection(other.file, file)) && (
                    <p className="text-sm text-muted-foreground">
                      Another file has the same name, size and modified date. Both are selected.
                    </p>
                  )}
                  {'percent' in status && (
                    <progress
                      className="w-full accent-primary"
                      aria-label={`Upload progress for ${file.name}`}
                      value={status.percent}
                      max={100}
                    />
                  )}
                  {mode.kind === 'create' && editable && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Document title">
                        {(control) => (
                          <Input
                            {...control}
                            aria-label={`Document title for ${file.name}`}
                            value={row.title}
                            onChange={(event) => change(row.id, { title: event.target.value })}
                          />
                        )}
                      </Field>
                      <Field label="Category override (optional)">
                        {(control) => (
                          <Input
                            {...control}
                            aria-label={`Category for ${file.name}`}
                            value={row.category ?? category}
                            onChange={(event) => change(row.id, { category: event.target.value })}
                          />
                        )}
                      </Field>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {attempted && (
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">
                {finished} of {rows.length} processed · {completed} successful
              </p>
              <progress
                className="w-full accent-primary"
                aria-label="Overall batch progress"
                value={rows.reduce(
                  (sum, { status }) =>
                    sum +
                    ('percent' in status ? status.percent : status.phase === 'ready' ? 0 : 100),
                  0,
                )}
                max={rows.length * 100}
              />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {ready.length > 0 && (
              <Button disabled={!canStart || !approved} onClick={() => ready.forEach(start)}>
                {mode.kind === 'create'
                  ? `Create ${ready.length} ${ready.length === 1 ? 'document' : 'documents'}`
                  : isReplacement
                    ? 'Replace attachment'
                    : `Upload ${ready.length} ${ready.length === 1 ? 'file' : 'files'}`}
              </Button>
            )}
            {pending > 1 && (
              <Button
                variant="secondary"
                onClick={() => {
                  for (const controller of attempts.current.values()) controller.abort();
                }}
              >
                Cancel pending uploads
              </Button>
            )}
          </div>
          {pending > 0 && (
            <p className="text-sm text-muted-foreground">
              Leaving this upload view cancels unfinished transfers.
            </p>
          )}
        </>
      )}
      <p role="status" className="sr-only">
        {announced}
      </p>
    </div>
  );
}
