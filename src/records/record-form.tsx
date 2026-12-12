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
import {
  parseTags,
  recordLabels,
  type LifeRecord,
  type PropertyRecord,
  type PropertyRecordKind,
  type RecordRef,
} from './model';
import { recordErrorMessages, recordService } from './record-service';
import { useVaultData } from '@/vault/vault-data';

type RecordFormProps = {
  kind: PropertyRecordKind;
  record?: PropertyRecord;
  linkTo?: RecordRef;
  onSaved: (record: LifeRecord) => void;
  onCancel: () => void;
};

const valueOf = (form: FormData, field: string) => String(form.get(field) ?? '').trim();

const categories = {
  document: [
    'Identification',
    'Education',
    'Insurance',
    'Property',
    'Transport',
    'Financial',
    'Receipts and warranties',
  ],
  asset: ['Vehicle', 'Property', 'Financial account', 'Insurance', 'Valuables'],
};

/** Shared by the standalone editor and the create-and-link step. */
export const RecordForm = ({ kind, record, linkTo, onSaved, onCancel }: RecordFormProps) => {
  const { vaults } = useVaultData();
  const fixedVault = record?.vaultId ?? linkTo?.vaultId;
  const initialVault = fixedVault ?? vaults?.[0]?.id ?? '';
  const suggestedCategory = kind === 'document' ? 'e.g. Identification' : 'e.g. Vehicle';
  const nameRef = React.useRef<HTMLInputElement>(null);
  const categoriesId = React.useId();
  const [category, setCategory] = React.useState(record?.category ?? '');
  const organizationLabel = kind === 'document' ? 'Issuer' : 'Provider';
  const hasOrganization =
    !!record?.organization ||
    ['identification', 'education', 'insurance', 'financial', 'financial account'].includes(
      category.trim().toLowerCase(),
    );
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
    const fields = {
      vaultId: fixedVault ?? valueOf(form, 'vault'),
      name,
      category: valueOf(form, 'category'),
      tags: parseTags(valueOf(form, 'tags')),
      organization:
        kind === 'document' || hasOrganization
          ? valueOf(form, 'organization')
          : (record?.organization ?? ''),
      notes: valueOf(form, 'notes'),
    };
    const result = await recordService.saveRecord(
      kind === 'document'
        ? {
            ...fields,
            kind,
            location: valueOf(form, 'location'),
            expiresOn: valueOf(form, 'expiry'),
            issuedOn: valueOf(form, 'issuedOn'),
            referenceNumber: valueOf(form, 'referenceNumber'),
          }
        : { ...fields, kind },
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
          label="Physical location (optional)"
          hint="Where the original or a paper copy is kept."
        >
          {(control) => (
            <Input
              {...control}
              name="location"
              autoComplete="off"
              defaultValue={record?.kind === 'document' ? record.location : undefined}
              placeholder="e.g. Blue folder in the hall cabinet"
            />
          )}
        </Field>
      )}
      <Field label="Category (optional)">
        {(control) => (
          <Input
            {...control}
            name="category"
            autoComplete="off"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            list={categoriesId}
            placeholder={suggestedCategory}
          />
        )}
      </Field>
      <datalist id={categoriesId}>
        {categories[kind].map((label) => (
          <option key={label} value={label} />
        ))}
      </datalist>
      {kind === 'document' && (
        <Field
          label="Expiry date (optional)"
          hint="The date appears on Home. You can set a reminder separately."
        >
          {(control) => (
            <Input
              {...control}
              type="date"
              name="expiry"
              defaultValue={record?.kind === 'document' ? record.expiresOn : undefined}
            />
          )}
        </Field>
      )}
      <Field label="Notes (optional)">
        {(control) => <Textarea {...control} name="notes" defaultValue={record?.notes} rows={3} />}
      </Field>
      <Field label="Tags (optional)" hint="Separate tags with commas.">
        {(control) => (
          <Input
            {...control}
            name="tags"
            autoComplete="off"
            defaultValue={record?.tags?.join(', ')}
          />
        )}
      </Field>
      {(kind === 'document' || hasOrganization) && (
        <details className="rounded-md border border-divider px-3">
          <summary className="cursor-pointer py-2.5 font-medium">Additional details</summary>
          <Field className="pb-3" label={`${organizationLabel} (optional)`}>
            {(control) => (
              <Input
                {...control}
                name="organization"
                autoComplete="off"
                defaultValue={record?.organization}
              />
            )}
          </Field>
          {kind === 'document' && (
            <div className="grid gap-3 pb-3 sm:grid-cols-2">
              <Field label="Reference number (optional)">
                {(control) => (
                  <Input
                    {...control}
                    name="referenceNumber"
                    autoComplete="off"
                    defaultValue={record?.kind === 'document' ? record.referenceNumber : undefined}
                  />
                )}
              </Field>
              <Field label="Issue date (optional)">
                {(control) => (
                  <Input
                    {...control}
                    name="issuedOn"
                    type="date"
                    defaultValue={record?.kind === 'document' ? record.issuedOn : undefined}
                  />
                )}
              </Field>
            </div>
          )}
        </details>
      )}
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
  kind: PropertyRecordKind;
  record?: PropertyRecord;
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
