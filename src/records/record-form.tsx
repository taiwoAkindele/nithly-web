import * as React from 'react';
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
import { Textarea } from '@/components/ui/textarea';
import { recordLabels, type LifeRecord, type LifeRecordKind, type RecordRef } from './model';
import { recordErrorMessages, recordService } from './record-service';
import { useVaultData } from '@/vault/vault-data';

type RecordFormProps = {
  kind: LifeRecordKind;
  record?: LifeRecord;
  linkTo?: RecordRef;
  onSaved: (record: LifeRecord) => void;
  onCancel: () => void;
};

const valueOf = (form: FormData, field: string) => String(form.get(field) ?? '').trim();

/** Shared by the standalone editor and the create-and-link step. */
export const RecordForm = ({ kind, record, linkTo, onSaved, onCancel }: RecordFormProps) => {
  const { vaults } = useVaultData();
  const fixedVault = record?.vaultId ?? linkTo?.vaultId;
  const initialVault = fixedVault ?? vaults?.[0]?.id ?? '';
  const suggestedCategory = kind === 'document' ? 'e.g. Identification' : 'e.g. Vehicle';
  const nameRef = React.useRef<HTMLInputElement>(null);
  const [error, setError] = React.useState('');
  const [nameError, setNameError] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const submit = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = valueOf(form, 'name');
    if (!name) {
      setNameError(`Enter a name for this ${kind}.`);
      nameRef.current?.focus();
      return;
    }
    setError('');
    setBusy(true);
    const result = await recordService.saveRecord(
      {
        kind,
        vaultId: fixedVault ?? valueOf(form, 'vault'),
        name,
        category: valueOf(form, 'category'),
        notes: valueOf(form, 'notes'),
        ...(kind === 'document'
          ? {
              location: valueOf(form, 'location'),
              expiresOn: valueOf(form, 'expiry'),
            }
          : {}),
      },
      record?.id,
      linkTo,
    );
    setBusy(false);
    if (!result.ok) {
      setError(recordErrorMessages[result.error]);
      return;
    }
    onSaved(result.value);
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
      {error && (
        <Alert variant="danger" title="Changes couldn’t be saved">
          {error}
        </Alert>
      )}
      <Field label="Name" error={nameError}>
        {(control) => (
          <Input
            {...control}
            ref={nameRef}
            name="name"
            defaultValue={record?.name}
            onChange={() => setNameError('')}
            autoComplete="off"
            required
          />
        )}
      </Field>
      {!fixedVault && (
        <Field label="Vault">
          {(control) => (
            <select
              {...control}
              name="vault"
              defaultValue={initialVault}
              required
              className="min-h-11 w-full rounded-md border border-input bg-surface px-3"
            >
              {vaults?.map((vault) => (
                <option key={vault.id} value={vault.id}>
                  {vault.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {kind === 'document' && (
        <Field
          label="Physical location"
          hint="Optional. Where the original or a paper copy is kept."
        >
          {(control) => (
            <Input
              {...control}
              name="location"
              autoComplete="off"
              defaultValue={record?.location}
              placeholder="e.g. Blue folder in the hall cabinet"
            />
          )}
        </Field>
      )}
      <details className="rounded-md border border-input px-3" open={record ? true : undefined}>
        <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium">
          Optional details
        </summary>
        <div className="space-y-4 pb-3">
          <Field label="Category">
            {(control) => (
              <Input
                {...control}
                name="category"
                autoComplete="off"
                defaultValue={record?.category}
                placeholder={suggestedCategory}
              />
            )}
          </Field>
          {kind === 'document' && (
            <Field
              label="Expiry date"
              hint="The date appears on Home. You can set a reminder separately."
            >
              {(control) => (
                <Input {...control} type="date" name="expiry" defaultValue={record?.expiresOn} />
              )}
            </Field>
          )}
          <Field label="Notes">
            {(control) => (
              <Textarea {...control} name="notes" defaultValue={record?.notes} rows={3} />
            )}
          </Field>
        </div>
      </details>
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          {linkTo ? 'Back' : 'Cancel'}
        </Button>
        <Button type="submit" disabled={busy || !initialVault}>
          {busy ? 'Saving…' : linkTo ? 'Create and link' : record ? 'Save changes' : `Add ${kind}`}
        </Button>
      </DialogFooter>
    </form>
  );
};

export const RecordDialog = ({
  kind,
  record,
  onSaved,
  trigger,
}: {
  kind: LifeRecordKind;
  record?: LifeRecord;
  onSaved?: (record: LifeRecord) => void;
  trigger: React.ReactElement;
}) => {
  const [open, setOpen] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{record ? `Edit ${kind}` : `Add ${kind}`}</DialogTitle>
          <DialogDescription>
            {recordLabels[kind]} information stays in this demo until refresh.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <RecordForm
            kind={kind}
            {...(record ? { record } : {})}
            onCancel={() => setOpen(false)}
            onSaved={(saved) => {
              setOpen(false);
              onSaved?.(saved);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};
