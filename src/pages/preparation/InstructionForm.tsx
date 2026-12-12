import * as React from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { parseTags, type InstructionRecord, type RecordRef } from '@/records/model';
import { recordErrorMessages, recordService } from '@/records/record-service';
import { useVaultData } from '@/vault/vault-data';
import { PreparationVaultField } from './PreparationVaultField';

export default function InstructionForm({
  record,
  linkTo,
  onSaved,
  onCancel,
}: {
  record?: InstructionRecord;
  linkTo?: RecordRef;
  onSaved: (record: RecordRef) => void;
  onCancel: () => void;
}) {
  const { vaults = [] } = useVaultData();
  const fixedVault = record?.vaultId ?? linkTo?.vaultId;
  const [vaultId, setVaultId] = React.useState(fixedVault ?? vaults[0]?.id ?? '');
  const [error, setError] = React.useState('');
  const [titleError, setTitleError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const titleRef = React.useRef<HTMLInputElement>(null);

  const submit = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = (key: string) => String(fields.get(key) ?? '');
    const name = value('name').trim();
    if (!name) {
      setTitleError('Enter a title.');
      titleRef.current?.focus();
      return;
    }
    setError('');
    setBusy(true);
    const result = await recordService.saveRecord(
      {
        kind: 'instruction',
        vaultId,
        name,
        content: value('content').trim(),
        ...(record
          ? {
              category: value('category').trim(),
              tags: parseTags(value('tags')),
              reviewOn: value('reviewOn'),
            }
          : {}),
      },
      record?.id,
      linkTo,
    );
    setBusy(false);
    if (result.ok) onSaved(result.value);
    else setError(recordErrorMessages[result.error]);
  };

  return (
    <form noValidate onSubmit={submit} className="grid gap-4">
      {error && (
        <Alert title="Instruction couldn’t be saved" variant="danger">
          {error}
        </Alert>
      )}
      <Field label="Title" error={titleError}>
        {(control) => (
          <Input
            {...control}
            ref={titleRef}
            name="name"
            required
            autoComplete="off"
            defaultValue={record?.name}
            onChange={() => setTitleError('')}
          />
        )}
      </Field>
      <Field
        label="Instructions (optional)"
        hint={record ? undefined : 'You can save a draft and add the instructions later.'}
      >
        {(control) => (
          <Textarea
            {...control}
            name="content"
            rows={linkTo ? 3 : 5}
            defaultValue={record?.content}
          />
        )}
      </Field>
      {!fixedVault && <PreparationVaultField value={vaultId} onChange={setVaultId} />}
      {record && (
        <>
          <Field label="Category (optional)">
            {(control) => (
              <Input
                {...control}
                name="category"
                autoComplete="off"
                defaultValue={record.category}
                placeholder="e.g. Household"
              />
            )}
          </Field>
          <Field label="Tags (optional)" hint="Separate tags with commas.">
            {(control) => (
              <Input
                {...control}
                name="tags"
                autoComplete="off"
                defaultValue={record.tags?.join(', ')}
              />
            )}
          </Field>
          <Field
            label="Review date (optional)"
            hint="This date appears on Home. You can set a reminder separately."
          >
            {(control) => (
              <Input {...control} name="reviewOn" type="date" defaultValue={record.reviewOn} />
            )}
          </Field>
        </>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          {linkTo ? 'Back' : 'Cancel'}
        </Button>
        <Button type="submit" disabled={busy || !vaultId}>
          {busy
            ? 'Saving…'
            : linkTo
              ? 'Create and link'
              : record
                ? 'Save changes'
                : 'Save instruction'}
        </Button>
      </div>
    </form>
  );
}
