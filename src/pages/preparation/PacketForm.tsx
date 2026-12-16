import * as React from 'react';
import { useRecordService } from '@/accounts/workspace-provider';
import { PlusIcon } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useConnectedRecords } from '@/records/connected-records';
import {
  canIncludeInPacket,
  matchesQuery,
  recordKey,
  recordLabels,
  toRecordRef,
  type PacketMember,
  type PacketRecord,
  type RecordRef,
} from '@/records/model';
import { recordErrorMessages } from '@/records/record-service';
import { RecordIcon } from '@/records/record-summary';
import { useVaultData } from '@/vault/vault-data';
import { PacketContents } from './PacketContents';
import { PreparationVaultField } from './PreparationVaultField';

export const PacketForm = ({
  record,
  onSaved,
  onCancel,
}: {
  record?: PacketRecord;
  onSaved: (ref: RecordRef) => void;
  onCancel: () => void;
}) => {
  const recordService = useRecordService();
  const { vaults = [] } = useVaultData();
  const { catalog } = useConnectedRecords();
  const [vaultId, setVaultId] = React.useState(record?.vaultId ?? vaults[0]?.id ?? '');
  const [selected, setSelected] = React.useState<readonly PacketMember[]>(record?.members ?? []);
  const [picker, setPicker] = React.useState<{ replaceId?: string }>();
  const [query, setQuery] = React.useState('');
  const [status, setStatus] = React.useState('');
  const [error, setError] = React.useState('');
  const [nameError, setNameError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const nameRef = React.useRef<HTMLInputElement>(null);
  const findRef = React.useRef<HTMLInputElement>(null);
  const addRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (picker) findRef.current?.focus();
  }, [picker]);

  const savedMembers = new Map(record?.members.map((member) => [member.id, member]));
  const members = selected.map((member) => savedMembers.get(member.id) ?? member);
  const included = new Set(
    members.filter(({ id }) => id !== picker?.replaceId).map(({ ref }) => recordKey(ref)),
  );
  const candidates = picker
    ? [...catalog.values()].filter(
        ({ ref, searchText }) =>
          canIncludeInPacket(vaultId, ref) &&
          !included.has(recordKey(ref)) &&
          matchesQuery(searchText, query),
      )
    : [];

  const openPicker = (replaceId?: string) => {
    setQuery('');
    setPicker(replaceId ? { replaceId } : {});
    setStatus('');
  };

  const closePicker = () => {
    setPicker(undefined);
    addRef.current?.focus();
  };

  const select = (ref: RecordRef, name: string) => {
    if (!canIncludeInPacket(vaultId, ref) || !recordService.hasRecord(ref)) {
      setError(recordErrorMessages.invalid_member);
      return;
    }
    const member = { id: crypto.randomUUID(), ref: toRecordRef(ref) };
    const replaceId = picker?.replaceId;
    setSelected((previous) =>
      replaceId
        ? previous.map((entry) => (entry.id === replaceId ? member : entry))
        : [...previous, member],
    );
    setError('');
    setStatus(replaceId ? `Record replaced with ${name}.` : `${name} added to the preview.`);
    if (replaceId) closePicker();
    else findRef.current?.focus();
  };

  const submit = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('name') ?? '').trim();
    if (!name) {
      setNameError('Enter a name for this packet.');
      nameRef.current?.focus();
      return;
    }
    setError('');
    setBusy(true);
    const result = await recordService.saveRecord(
      {
        kind: 'emergency-packet',
        name,
        vaultId,
        purpose: String(fields.get('purpose') ?? '').trim(),
        members,
      },
      record?.id,
    );
    setBusy(false);
    if (result.ok) onSaved(result.value);
    else setError(recordErrorMessages[result.error]);
  };

  return (
    <form noValidate onSubmit={submit} className="grid gap-4">
      {error && (
        <Alert title="Packet couldn’t be updated" variant="danger">
          {error}
        </Alert>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <div className="grid gap-4 rounded-md border border-divider bg-surface p-4 sm:p-5">
            <Field label="Packet name" error={nameError}>
              {(control) => (
                <Input
                  {...control}
                  ref={nameRef}
                  name="name"
                  required
                  autoComplete="off"
                  defaultValue={record?.name}
                  onChange={() => setNameError('')}
                />
              )}
            </Field>
            <Field label="Purpose (optional)">
              {(control) => (
                <Textarea {...control} name="purpose" rows={3} defaultValue={record?.purpose} />
              )}
            </Field>
            {!record && (
              <PreparationVaultField
                value={vaultId}
                onChange={setVaultId}
                locked={members.length > 0}
              />
            )}
          </div>
          {picker && (
            <section
              aria-labelledby="packet-picker"
              className="space-y-4 rounded-md border border-divider bg-surface p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="packet-picker" className="font-semibold">
                  {picker.replaceId ? 'Choose a replacement' : 'Add from this vault'}
                </h2>
                <Button variant="ghost" onClick={closePicker}>
                  Done
                </Button>
              </div>
              <Field label="Find a record">
                {(control) => (
                  <Input
                    {...control}
                    ref={findRef}
                    type="search"
                    value={query}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.preventDefault();
                    }}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                )}
              </Field>
              {candidates.length ? (
                <ul
                  aria-label="Available records"
                  className="max-h-72 divide-y divide-divider overflow-y-auto rounded-md border border-input"
                >
                  {candidates.map(({ ref, name, presentation, draft }) => (
                    <li key={recordKey(ref)}>
                      <button
                        type="button"
                        className="group flex min-h-12 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left hover:bg-hover"
                        onClick={() => select(ref, name)}
                      >
                        <RecordIcon kind={presentation} />
                        <span className="min-w-0 flex-1">
                          <span className="block wrap-anywhere font-medium">{name}</span>
                          <span className="block text-sm text-muted-foreground group-hover:text-foreground">
                            {recordLabels[presentation]}
                          </span>
                        </span>
                        {draft && <Badge variant="outline">Draft</Badge>}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No matching records in this vault.</p>
              )}
            </section>
          )}
        </div>
        <section
          aria-labelledby="packet-preview"
          className="min-w-0 space-y-4 rounded-md border border-divider bg-surface p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="packet-preview" className="font-semibold">
              Packet preview
            </h2>
            <Button
              variant="secondary"
              ref={addRef}
              onClick={() => openPicker()}
              disabled={!vaultId}
            >
              <PlusIcon aria-hidden /> Add records
            </Button>
          </div>
          <PacketContents
            vaultId={vaultId}
            members={members}
            actions={(member, name) => (
              <div className="flex flex-wrap gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Replace ${name}`}
                  onClick={() => openPicker(member.id)}
                >
                  Replace
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove ${name}`}
                  onClick={() => {
                    setSelected((previous) => previous.filter(({ id }) => id !== member.id));
                    if (picker?.replaceId === member.id) closePicker();
                    else addRef.current?.focus();
                    setStatus(`${name} removed from the preview.`);
                  }}
                >
                  Remove
                </Button>
              </div>
            )}
          />
          <p role="status" className="sr-only">
            {status}
          </p>
        </section>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || !vaultId}>
          {busy ? 'Saving…' : record ? 'Save changes' : 'Save packet'}
        </Button>
      </div>
    </form>
  );
};
