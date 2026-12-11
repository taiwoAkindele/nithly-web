import * as React from 'react';
import { EyeIcon, EyeOffIcon, PlusIcon, SparklesIcon, Trash2Icon } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/password-input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { ItemError, ItemField, ItemKind, VaultItem } from '@/vault/item-service';
import { useVaultData } from '@/vault/vault-data';
import {
  ALL_CHARACTER_SETS,
  DEFAULT_PASSWORD_LENGTH,
  generatePassword,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  type CharacterSet,
} from '@/vault/password-generator';
import { BusyButton, useFocusFirstError, type FieldErrors } from '../auth/form-parts';

const itemErrorMessages: Record<ItemError, string> = {
  not_found: 'This item no longer exists. It may have been deleted on another device.',
  unavailable: 'Nithly can’t be reached right now. Try again in a moment.',
};

const characterSetLabels: Record<CharacterSet, string> = {
  lowercase: 'Lowercase',
  uppercase: 'Uppercase',
  digits: 'Digits',
  symbols: 'Symbols',
};

const isCharacterSet = (value: string): value is CharacterSet =>
  ALL_CHARACTER_SETS.some((set) => set === value);

const newField = (label = '', hidden = true): ItemField => ({
  id: crypto.randomUUID(),
  label,
  value: '',
  hidden,
});

const templateFields = (kind: ItemKind): ItemField[] =>
  kind === 'single' ? [newField()] : [newField('Username', false), newField('Password')];

const parseTags = (text: string): string[] => {
  const seen = new Set<string>();
  return text
    .split(',')
    .map((tag) => tag.trim())
    .filter((tag) => {
      const key = tag.toLocaleLowerCase();
      if (!tag || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

/**
 * Makes a password on this device and fills it into the field it was opened
 * from. The new value is never shown here: the field it goes into is masked.
 */
const PasswordGenerator = ({ onGenerate }: { onGenerate: (password: string) => void }) => {
  const [length, setLength] = React.useState(String(DEFAULT_PASSWORD_LENGTH));
  const [sets, setSets] = React.useState<CharacterSet[]>([...ALL_CHARACTER_SETS]);
  const [error, setError] = React.useState<string>();
  const [filled, setFilled] = React.useState(0);
  const setsLabelId = React.useId();

  const generate = () => {
    const parsed = Number(length);
    if (!Number.isInteger(parsed) || parsed < MIN_PASSWORD_LENGTH || parsed > MAX_PASSWORD_LENGTH) {
      setError(`Choose a length from ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH}.`);
      return;
    }
    setError(undefined);
    onGenerate(generatePassword({ length: parsed, sets }));
    setFilled((count) => count + 1);
  };

  return (
    <div className="flex flex-col gap-4 rounded-md border border-divider bg-surface p-4">
      <Field label="Length" error={error}>
        {(control) => (
          <Input
            type="number"
            inputMode="numeric"
            min={MIN_PASSWORD_LENGTH}
            max={MAX_PASSWORD_LENGTH}
            value={length}
            onChange={(event) => setLength(event.target.value)}
            className="w-28"
            {...control}
          />
        )}
      </Field>
      <div className="flex flex-col gap-2">
        <Label id={setsLabelId} asChild>
          <span>Characters</span>
        </Label>
        <ToggleGroup
          type="multiple"
          value={sets}
          onValueChange={(values) => {
            const chosen = values.filter(isCharacterSet);
            if (chosen.length > 0) setSets(chosen);
          }}
          aria-labelledby={setsLabelId}
          className="flex-wrap"
        >
          {ALL_CHARACTER_SETS.map((set) => (
            <ToggleGroupItem key={set} value={set}>
              {characterSetLabels[set]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" onClick={generate}>
          <SparklesIcon aria-hidden />
          {filled === 0 ? 'Fill in a new password' : 'Make another'}
        </Button>
        <span role="status" className="text-sm text-muted-foreground">
          {filled > 0 && 'New password filled in. It’s masked; use Show to see it.'}
        </span>
      </div>
    </div>
  );
};

/** One value, masked or not, and the generator for a masked one. */
const ValueInput = ({
  field,
  valueLabel,
  generatorLabel,
  errors,
  onChange,
}: {
  field: ItemField;
  valueLabel: React.ReactNode;
  generatorLabel: string;
  errors: FieldErrors;
  onChange: (changes: Partial<ItemField>) => void;
}) => {
  const [generatorOpen, setGeneratorOpen] = React.useState(false);

  return (
    <div className="flex flex-col gap-3">
      <Field label={valueLabel} error={errors[`value-${field.id}`]}>
        {(control) =>
          field.hidden ? (
            <PasswordInput
              value={field.value}
              onChange={(event) => onChange({ value: event.target.value })}
              {...control}
            />
          ) : (
            <Input
              value={field.value}
              autoComplete="off"
              onChange={(event) => onChange({ value: event.target.value })}
              {...control}
            />
          )
        }
      </Field>
      {field.hidden && (
        <>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-3 w-fit"
            aria-expanded={generatorOpen}
            aria-label={generatorLabel}
            onClick={() => setGeneratorOpen((open) => !open)}
          >
            <SparklesIcon aria-hidden />
            <span aria-hidden>Generate</span>
          </Button>
          {generatorOpen && <PasswordGenerator onGenerate={(value) => onChange({ value })} />}
        </>
      )}
    </div>
  );
};

/** The add and edit form, in one step (PRD §03). */
export const ItemForm = ({
  vaultId,
  item,
  close,
  onSaved,
  onBack,
}: {
  vaultId: string;
  item: VaultItem | undefined;
  close: () => void;
  onSaved?: (item: VaultItem) => void;
  onBack?: () => void;
}) => {
  const notify = useToast();
  const { saveItem: save } = useVaultData();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [name, setName] = React.useState(item?.name ?? '');
  const [kind, setKind] = React.useState<ItemKind>(item?.kind ?? 'single');
  const [fields, setFields] = React.useState<ItemField[]>(
    () => item?.fields.map((field) => ({ ...field })) ?? templateFields('single'),
  );
  const [notes, setNotes] = React.useState(item?.notes ?? '');
  const [tags, setTags] = React.useState(item?.tags.join(', ') ?? '');
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [error, setError] = React.useState<ItemError>();
  const [busy, setBusy] = React.useState(false);
  const kindLabelId = React.useId();
  useFocusFirstError(formRef, errors);

  const changeKind = (next: string) => {
    if (next !== 'single' && next !== 'group') return;
    setKind(next);
    setFields(templateFields(next));
    setErrors({});
  };

  const changeField = (id: string, changes: Partial<ItemField>) => {
    setFields((current) =>
      current.map((field) => (field.id === id ? { ...field, ...changes } : field)),
    );
  };

  const validate = (): FieldErrors => {
    const found: FieldErrors = {};
    if (!name.trim()) found['name'] = 'Give the item a name.';

    const seen = new Set<string>();
    for (const field of fields) {
      const label = field.label.trim();
      const key = label.toLocaleLowerCase();
      if (!label) {
        found[`label-${field.id}`] = kind === 'single' ? 'Enter a key.' : 'Give the field a label.';
      } else if (seen.has(key)) {
        found[`label-${field.id}`] = 'Each field needs its own label.';
      }
      seen.add(key);
      if (!field.value) found[`value-${field.id}`] = 'Enter a value.';
    }
    return found;
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setError(undefined);
    setBusy(true);
    const result = await save({
      ...(item ? { id: item.id } : {}),
      vaultId,
      name: name.trim(),
      kind,
      fields: fields.map((field) => ({ ...field, label: field.label.trim() })),
      notes: notes.trim(),
      tags: parseTags(tags),
    });
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }
    notify({
      title: item ? `“${result.value.name}” saved` : `“${result.value.name}” added`,
      variant: 'success',
    });
    onSaved?.(result.value);
    close();
  };

  return (
    <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
      <Alert title="Sample vault" variant="info">
        Items are kept in memory until you refresh. Nothing is encrypted or sent yet.
      </Alert>
      {error && (
        <Alert title="Not saved" variant="danger">
          {itemErrorMessages[error]}
        </Alert>
      )}

      <Field label="Name" error={errors['name']}>
        {(control) => (
          <Input
            value={name}
            autoComplete="off"
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Staging database"
            {...control}
          />
        )}
      </Field>

      {!item && (
        <div className="flex flex-col gap-2">
          <Label id={kindLabelId} asChild>
            <span>Type</span>
          </Label>
          <ToggleGroup
            type="single"
            value={kind}
            onValueChange={changeKind}
            aria-labelledby={kindLabelId}
          >
            <ToggleGroupItem value="single">Single value</ToggleGroupItem>
            <ToggleGroupItem value="group">Group of fields</ToggleGroupItem>
          </ToggleGroup>
        </div>
      )}

      {kind === 'single' ? (
        fields.slice(0, 1).map((field) => (
          <div key={field.id} className="flex flex-col gap-5">
            <Field label="Key" hint="e.g. API_KEY" error={errors[`label-${field.id}`]}>
              {(control) => (
                <Input
                  value={field.label}
                  autoComplete="off"
                  spellCheck={false}
                  className="font-mono"
                  onChange={(event) => changeField(field.id, { label: event.target.value })}
                  {...control}
                />
              )}
            </Field>
            <ValueInput
              field={field}
              valueLabel="Value"
              generatorLabel="Generate a value"
              errors={errors}
              onChange={(changes) => changeField(field.id, changes)}
            />
          </div>
        ))
      ) : (
        <fieldset className="flex flex-col gap-4">
          <legend className="mb-3 text-[0.9375rem] font-semibold">Fields</legend>
          {fields.map((field, index) => {
            const number = index + 1;
            return (
              <div
                key={field.id}
                className="flex flex-col gap-3 rounded-md border border-divider p-4"
              >
                <Field
                  label={
                    <>
                      <span className="sr-only">Field {number} </span>Label
                    </>
                  }
                  error={errors[`label-${field.id}`]}
                >
                  {(control) => (
                    <Input
                      value={field.label}
                      autoComplete="off"
                      onChange={(event) => changeField(field.id, { label: event.target.value })}
                      {...control}
                    />
                  )}
                </Field>
                <ValueInput
                  field={field}
                  valueLabel={
                    <>
                      <span className="sr-only">Field {number} </span>Value
                    </>
                  }
                  generatorLabel={`Generate field ${number} value`}
                  errors={errors}
                  onChange={(changes) => changeField(field.id, changes)}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="-ml-3"
                    aria-pressed={field.hidden}
                    aria-label={`Mask field ${number} value`}
                    onClick={() => changeField(field.id, { hidden: !field.hidden })}
                  >
                    {field.hidden ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
                    <span aria-hidden>{field.hidden ? 'Masked' : 'Not masked'}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove field ${number}`}
                    disabled={fields.length === 1}
                    onClick={() =>
                      setFields((current) => current.filter((other) => other.id !== field.id))
                    }
                  >
                    <Trash2Icon aria-hidden />
                    <span aria-hidden>Remove</span>
                  </Button>
                </div>
              </div>
            );
          })}
          <Button
            type="button"
            variant="secondary"
            className="w-fit"
            onClick={() => setFields((current) => [...current, newField()])}
          >
            <PlusIcon aria-hidden />
            Add field
          </Button>
        </fieldset>
      )}

      <Field label="Notes" hint="Optional. Encrypted like the values.">
        {(control) => (
          <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} {...control} />
        )}
      </Field>

      <Field label="Tags" hint="Optional. Separate tags with commas.">
        {(control) => (
          <Input
            value={tags}
            autoComplete="off"
            onChange={(event) => setTags(event.target.value)}
            placeholder="e.g. staging, database"
            {...control}
          />
        )}
      </Field>

      <DialogFooter>
        {onBack ? (
          <Button variant="secondary" onClick={onBack} disabled={busy}>
            Back
          </Button>
        ) : (
          <DialogClose asChild>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
        )}
        <BusyButton type="submit" busy={busy} busyLabel="Saving…">
          {item ? 'Save changes' : onSaved ? 'Create and link' : 'Add item'}
        </BusyButton>
      </DialogFooter>
    </form>
  );
};

/** Adds an item, or edits `item` when given. The form starts fresh on every open. */
export const ItemDialog = ({
  vaultId,
  item,
  open,
  onOpenChange,
}: {
  vaultId: string;
  item?: VaultItem | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{item ? `Edit “${item.name}”` : 'Add item'}</DialogTitle>
          <DialogDescription>
            Everything you enter here is encrypted on this device before it’s saved.
          </DialogDescription>
        </DialogHeader>
        {open && <ItemForm vaultId={vaultId} item={item} close={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
};
