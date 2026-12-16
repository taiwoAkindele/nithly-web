import * as React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/layouts/page-header';
import { useWorkspace } from '@/accounts/workspace-provider';
import type { AttachmentScope } from '@/attachments/attachment-service';
import { formatBytes } from '@/attachments/model';
import { useConnectedRecords } from '@/records/connected-records';
import { RecordChoice } from '@/records/record-choice';
import { matchesQuery, recordKey, type LifeRecord, type RecordSummary } from '@/records/model';
import { errorText, type Draft, type Selection, type Update } from '@/sharing/model';
import { PeopleNav } from '@/sharing/people-nav';
import { expiryLabel, RecordDisclosure } from '@/sharing/record-disclosure';
import { sharingService } from '@/sharing/sharing-service';
import { eligibleRecord, selectionKey } from '@/sharing/snapshots';
import { useSharingActor, useSharingChanges } from '@/sharing/use-sharing';

const pageSize = 24;
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const localInput = (timestamp?: number) => {
  if (timestamp === undefined) return '';
  const date = new Date(timestamp);
  return new Date(timestamp - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

const FileVersions = ({
  record,
  selection,
  scope,
  change,
}: {
  record: Extract<LifeRecord, { kind: 'document' }>;
  selection: Selection;
  scope: AttachmentScope;
  change: (selection: Selection) => void;
}) => {
  const [open, setOpen] = React.useState(false);
  const group = open ? scope.list({ ...record, kind: 'document' }) : undefined;
  return (
    <details
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="rounded-md border border-divider"
    >
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
        Attachment versions · {selection.files.length} selected
      </summary>
      {open &&
        (group?.attachments.length ? (
          <div className="max-h-64 space-y-3 overflow-y-auto border-t border-divider p-3">
            {group.attachments.map((attachment) => (
              <fieldset key={attachment.id} className="space-y-1">
                <legend className="wrap-anywhere text-sm font-semibold">
                  {attachment.displayName}
                </legend>
                {attachment.versions.map((version) => (
                  <label key={version.id} className="flex min-h-9 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-primary"
                      checked={selection.files.some(({ versionId }) => versionId === version.id)}
                      onChange={(event) =>
                        change({
                          ...selection,
                          files: event.target.checked
                            ? [
                                ...selection.files,
                                { attachmentId: attachment.id, versionId: version.id },
                              ]
                            : selection.files.filter(({ versionId }) => versionId !== version.id),
                        })
                      }
                    />
                    Version {version.number} · {version.format.toUpperCase()} ·{' '}
                    {formatBytes(version.size)}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        ) : (
          <p className="px-3 pb-3 text-sm text-muted-foreground">No retained attachments.</p>
        ))}
    </details>
  );
};

type Preview = Extract<ReturnType<typeof sharingService.preview>, { ok: true }>['value'];

export const SharePage = () => {
  const actor = useSharingActor();
  const { attachments: attachmentService } = useWorkspace();
  useSharingChanges();
  const [params] = useSearchParams();
  const { data, catalog, ready } = useConnectedRecords();
  const navigate = useNavigate();
  const notify = useToast();
  const updateId = params.get('update');
  const requestedContact = params.get('contact');
  const updateEntry = params.get('entry');
  const updateDraft =
    updateId && updateEntry
      ? sharingService.updateSelection(actor, updateId, updateEntry)
      : undefined;
  const specified = data.records.find(({ id }) => id === params.get('record'));
  const [selections, setSelections] = React.useState<Selection[]>(
    () => updateDraft?.selections ?? (specified ? [{ source: specified, files: [] }] : []),
  );
  const [contactId, setContactId] = React.useState(
    updateDraft?.contactId ?? requestedContact ?? '',
  );
  const [updateMode, setUpdateMode] = React.useState<Update['mode']>('replace');
  const [expiryInput, setExpiry] = React.useState(localInput(updateDraft?.expiresAt));
  const [query, setQuery] = React.useState('');
  const [count, setCount] = React.useState(pageSize);
  const [error, setError] = React.useState('');
  const [review, setReview] = React.useState<{
    draft: Draft;
    preview: Preview;
    operation: string;
  }>();
  const reviewHeading = React.useRef<HTMLHeadingElement>(null);
  const editorHeading = React.useRef<HTMLHeadingElement>(null);
  const restoreEditorFocus = React.useRef(false);
  const scope = React.useMemo(
    () => actor && attachmentService.open(actor.signal),
    [actor, attachmentService],
  );
  const allowed = React.useMemo(
    () => new Set(updateDraft?.selections.map(selectionKey)),
    [updateDraft],
  );
  const recipients = sharingService.listContacts(actor).filter(({ recipient }) => recipient?.ready);
  const chosen = React.useMemo(() => new Set(selections.map(selectionKey)), [selections]);
  const sources = React.useMemo(
    () => new Map(data.records.map((record) => [recordKey(record), record])),
    [data.records],
  );
  const candidates = React.useMemo(
    () =>
      [...catalog.values()].filter(
        (record) =>
          eligibleRecord(record.ref) &&
          (!updateId || allowed.has(selectionKey({ source: record.ref, files: [] }))) &&
          matchesQuery(record.searchText, query),
      ),
    [catalog, allowed, query, updateId],
  );
  const recipient = recipients.find(({ id }) => id === contactId);
  const selectedRecipient = recipient?.id ?? '';

  React.useEffect(() => {
    if (review) reviewHeading.current?.focus();
    else if (restoreEditorFocus.current) {
      restoreEditorFocus.current = false;
      editorHeading.current?.focus();
    }
  }, [review]);

  const change = (selection: Selection) =>
    setSelections((current) =>
      current.map((entry) => (selectionKey(entry) === selectionKey(selection) ? selection : entry)),
    );
  const addOrRemove = (selection: Selection, add: boolean) => {
    if (add && selections.length >= 50) {
      setError('Select up to 50 records per share.');
      return;
    }
    setError('');
    const key = selectionKey(selection);
    setSelections((current) =>
      add
        ? [...current, selection]
        : current.filter(
            (entry) =>
              selectionKey(entry) !== key &&
              (selection.packet || entry.packet !== recordKey(selection.source)),
          ),
    );
  };
  const previewShare = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const draft: Draft = {
      contactId: selectedRecipient,
      selections,
      ...(expiryInput ? { expiresAt: new Date(expiryInput).getTime() } : {}),
      ...(updateId && updateEntry
        ? { update: { shareId: updateId, entryId: updateEntry, mode: updateMode } }
        : {}),
    };
    // Preserve the original absolute instant when an update keeps the displayed expiry.
    if (
      expiryInput &&
      updateDraft?.expiresAt !== undefined &&
      expiryInput === localInput(updateDraft.expiresAt)
    )
      draft.expiresAt = updateDraft.expiresAt;
    const result = sharingService.preview(actor, draft);
    if (!result.ok) {
      setError(errorText[result.error]);
      return;
    }
    setError('');
    setReview({ draft, preview: result.value, operation: crypto.randomUUID() });
  };
  const issue = () => {
    if (!review) return;
    const result = sharingService.issue(actor, review.draft, review.preview, review.operation);
    if (!result.ok) {
      setError(errorText[result.error]);
      // A stale review can't be confirmed again: the owner has to make a new preview.
      if (result.error === 'conflict') {
        restoreEditorFocus.current = true;
        setReview(undefined);
      }
      return;
    }
    const mode = review.draft.update?.mode;
    notify({
      title: mode ? 'Updated information shared' : 'Information shared',
      description:
        mode === 'replace'
          ? 'The earlier version is no longer available to the recipient.'
          : mode === 'keep'
            ? 'The recipient can open both the earlier and the updated version.'
            : 'The recipient can open the information you selected.',
      variant: 'success',
    });
    void navigate('/people/shared-by-me');
  };

  return (
    <>
      <PageHeader
        title={updateId ? 'Share updated information' : 'Share information'}
        description="Choose a recipient and review exactly what they can access."
      />
      <PeopleNav />
      {error && <Alert className="mb-4" title={error} variant="danger" />}
      {review ? (
        <div className="space-y-4">
          <section className="space-y-2 rounded-md border border-divider bg-surface p-4">
            <h2 ref={reviewHeading} tabIndex={-1} className="text-lg font-semibold">
              Review sharing
            </h2>
            <p className="wrap-anywhere">
              {review.preview.recipient.name} · {review.preview.recipient.email}
            </p>
            <p>
              {expiryLabel(review.preview.expiresAt)}
              {review.preview.expiresAt !== undefined && ' · ' + zone}
            </p>
            {review.preview.previous && (
              <div className="space-y-1 text-sm">
                <p className="font-semibold">
                  {review.draft.update?.mode === 'replace'
                    ? 'Earlier version to replace'
                    : 'Earlier version that stays available'}
                </p>
                <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                  {review.preview.previous.map(({ id, title, files }) => (
                    <li className="wrap-anywhere" key={id}>
                      {title}
                      {files.length > 0 &&
                        ' · ' +
                          files
                            .map(({ label, number }) => label + ' (version ' + number + ')')
                            .join(', ')}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="text-sm text-muted-foreground">
              The recipient will see exactly what is shown below. Revoking access later stops them
              opening it in Nithly, but they may keep anything already downloaded or copied.
            </p>
          </section>
          {review.preview.records.map((record) => (
            <RecordDisclosure key={record.id} record={record} ownerPreview />
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                restoreEditorFocus.current = true;
                setReview(undefined);
                setError('');
              }}
            >
              Back to selection
            </Button>
            <Button onClick={issue}>Confirm share</Button>
          </div>
        </div>
      ) : !ready ? (
        <p role="status">Loading records…</p>
      ) : updateId && !updateDraft ? (
        <Alert title="This share scope is no longer available" variant="warning">
          <Link to="/people/shared-by-me">Back to Shared by me</Link>
        </Alert>
      ) : (
        <form className="space-y-4" onSubmit={previewShare}>
          <section className="space-y-3 rounded-md border border-divider bg-surface p-4">
            <h2 ref={editorHeading} tabIndex={-1} className="font-semibold">
              Recipient
            </h2>
            <Field label="Choose a trusted recipient">
              {(input) => (
                <select
                  {...input}
                  className="min-h-11 max-w-full rounded-md border border-input bg-surface px-3"
                  value={selectedRecipient}
                  required
                  disabled={!recipients.length}
                  onChange={(event) => setContactId(event.target.value)}
                >
                  <option value="">Choose a recipient</option>
                  {recipients
                    .filter(({ id }) => !updateId || updateDraft?.contactId === id)
                    .map(({ id, name, email }) => (
                      <option key={id} value={id}>
                        {name} · {email}
                      </option>
                    ))}
                </select>
              )}
            </Field>
            {requestedContact && contactId === requestedContact && !recipient && (
              // A remembered or linked person who is gone or not ready is never swapped for another.
              <Alert
                title="That person can’t receive shared information right now"
                variant="warning"
              >
                Choose a trusted person who is ready.
              </Alert>
            )}
            {recipient && (
              <p className="wrap-anywhere text-sm text-muted-foreground">
                Selected address · {recipient.email}
              </p>
            )}
            {!recipients.length && (
              <p className="text-sm text-muted-foreground">
                Invite a person and complete demo acceptance in{' '}
                <Link to="/people">Trusted People</Link>.
              </p>
            )}
          </section>
          <section className="space-y-3 rounded-md border border-divider bg-surface p-4">
            <h2 className="font-semibold">Choose records</h2>
            <p className="text-sm text-muted-foreground">
              Passwords, credentials, and secure notes are available for private packet preparation
              only. Related records and attachments require their own selections.
            </p>
            <Field label="Find eligible records">
              {(input) => (
                <Input
                  {...input}
                  type="search"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setCount(pageSize);
                  }}
                />
              )}
            </Field>
            <ul
              aria-label="Eligible records"
              className="max-h-64 divide-y divide-divider overflow-y-auto rounded-md border border-input"
            >
              {candidates.slice(0, count).map((record) => {
                const selection = { source: record.ref, files: [] };
                return (
                  <li key={recordKey(record.ref)}>
                    <RecordChoice
                      record={record}
                      context={record.vaultName}
                      checked={chosen.has(selectionKey(selection))}
                      onChange={(add) => addOrRemove(selection, add)}
                    />
                  </li>
                );
              })}
            </ul>
            {!candidates.length && (
              <p className="text-sm text-muted-foreground">No matching eligible records.</p>
            )}
            {candidates.length > count && (
              <Button variant="secondary" size="sm" onClick={() => setCount(count + pageSize)}>
                Show more records
              </Button>
            )}
            <p role="status" className="text-sm font-medium">
              {selections.length} selected
            </p>
          </section>
          {selections.map((selection) => {
            const key = selectionKey(selection);
            const record = sources.get(recordKey(selection.source));
            const choice = (member: RecordSummary, packet: string) => {
              const entry = { source: member.ref, packet, files: [] };
              return (
                <li key={recordKey(member.ref)}>
                  <RecordChoice
                    record={member}
                    checked={chosen.has(selectionKey(entry))}
                    onChange={(add) => addOrRemove(entry, add)}
                  />
                </li>
              );
            };
            return (
              <section
                key={key}
                className="min-w-0 space-y-3 rounded-md border border-divider bg-surface p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="min-w-0 wrap-anywhere font-semibold">
                    {record?.name ?? 'Unavailable selection'}
                  </h3>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={'Remove ' + (record?.name ?? 'unavailable selection')}
                    onClick={() => addOrRemove(selection, false)}
                  >
                    Remove
                  </Button>
                </div>
                {selection.packet && (
                  <p className="text-sm text-muted-foreground">Selected inside a packet</p>
                )}
                {record?.kind === 'emergency-packet' && (
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-semibold">Choose packet records</legend>
                    <ul className="divide-y divide-divider rounded-md border border-input">
                      {record.members.map((member) => {
                        const source = !member.unavailable && catalog.get(recordKey(member.ref));
                        if (!source || !eligibleRecord(source.ref)) return null;
                        if (
                          updateId &&
                          !allowed.has(
                            selectionKey({
                              source: source.ref,
                              packet: recordKey(record),
                              files: [],
                            }),
                          )
                        )
                          return null;
                        return choice(source, recordKey(record));
                      })}
                    </ul>
                    <p className="text-sm text-muted-foreground">
                      Unavailable entries and credentials cannot be included.
                    </p>
                  </fieldset>
                )}
                {(record?.kind === 'instruction' || record?.kind === 'emergency-packet') && (
                  <div className="space-y-2">
                    <details className="rounded-md border border-divider p-3">
                      <summary className="cursor-pointer text-sm">
                        Read {record.kind === 'instruction' ? 'instruction' : 'packet purpose'}
                      </summary>
                      <p className="mt-2 wrap-anywhere whitespace-pre-wrap text-sm">
                        {record.kind === 'instruction' ? record.content : record.purpose}
                      </p>
                      <label className="mt-3 flex gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={Boolean(selection.reviewed)}
                          className="size-4 shrink-0 accent-primary"
                          onChange={(event) => {
                            const next = { ...selection };
                            if (event.target.checked) next.reviewed = true;
                            else delete next.reviewed;
                            change(next);
                          }}
                        />
                        I reviewed this {record.kind === 'instruction' ? 'instruction' : 'purpose'}{' '}
                        for sharing.
                      </label>
                    </details>
                  </div>
                )}
                {record?.kind === 'document' && (
                  <>
                    {(record.referenceNumber || record.location) && (
                      <details className="rounded-md border border-divider p-3">
                        <summary className="cursor-pointer text-sm">
                          Optional private fields
                        </summary>
                        {(['reference', 'location'] as const).map(
                          (keyName) =>
                            (keyName === 'reference'
                              ? record.referenceNumber
                              : record.location) && (
                              <label className="mt-2 flex gap-2 text-sm" key={keyName}>
                                <input
                                  type="checkbox"
                                  className="size-4 accent-primary"
                                  checked={Boolean(selection[keyName])}
                                  onChange={(event) => {
                                    const next = { ...selection };
                                    if (event.target.checked) next[keyName] = true;
                                    else delete next[keyName];
                                    change(next);
                                  }}
                                />
                                {keyName === 'reference'
                                  ? 'Include reference number'
                                  : 'Include physical location'}
                              </label>
                            ),
                        )}
                      </details>
                    )}
                    {scope && (
                      <FileVersions
                        record={record}
                        selection={selection}
                        scope={scope}
                        change={change}
                      />
                    )}
                  </>
                )}
              </section>
            );
          })}
          <details
            className="rounded-md border border-divider bg-surface p-4"
            open={expiryInput ? true : undefined}
          >
            <summary className="cursor-pointer font-medium">Access expiry (optional)</summary>
            <Field
              className="mt-3"
              label="Expiry date and time"
              hint={'Timezone · ' + zone + '. Leave blank for no expiry.'}
            >
              {(input) => (
                <Input
                  {...input}
                  type="datetime-local"
                  value={expiryInput}
                  onChange={(event) => setExpiry(event.target.value)}
                />
              )}
            </Field>
          </details>
          {updateId && (
            <fieldset className="space-y-2 rounded-md border border-divider bg-surface p-4">
              <legend className="px-1 font-semibold">Earlier version</legend>
              <label className="flex gap-2">
                <input
                  type="radio"
                  name="update"
                  checked={updateMode === 'replace'}
                  onChange={() => setUpdateMode('replace')}
                />{' '}
                Replace the earlier version (recommended)
              </label>
              <label className="flex gap-2">
                <input
                  type="radio"
                  name="update"
                  checked={updateMode === 'keep'}
                  onChange={() => setUpdateMode('keep')}
                />{' '}
                Keep both versions available
              </label>
            </fieldset>
          )}
          <Button type="submit" disabled={!selectedRecipient || !selections.length}>
            Review sharing
          </Button>
        </form>
      )}
    </>
  );
};
