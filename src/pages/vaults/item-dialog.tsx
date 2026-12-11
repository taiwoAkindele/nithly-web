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
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/password-input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { parseTags } from '@/records/model';
import type {
  CredentialTemplate,
  ItemError,
  ItemField,
  ItemKind,
  VaultItem,
} from '@/vault/item-service';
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

const newField = (label = '', hidden = true, role?: ItemField['role']): ItemField => ({
  id: crypto.randomUUID(),
  label,
  value: '',
  hidden,
  ...(role ? { role } : {}),
});

const templateFields = (kind: ItemKind): ItemField[] =>
  kind === 'single' ? [newField()] : [newField('Username', false), newField('Password')];

const templates: Record<CredentialTemplate, { label: string; fields: () => ItemField[] }> = {
  account: {
    label: 'Account login',
    fields: () => [
      newField('Username', false),
      newField('Password', true, 'password'),
      newField('Website', false),
    ],
  },
  wifi: {
    label: 'Wi-Fi',
    fields: () => [newField('Network', false), newField('Password', true, 'password')],
  },
  'api-key': { label: 'API key', fields: () => [newField('API key')] },
  token: { label: 'Access token', fields: () => [newField('Access token')] },
  licence: { label: 'Software licence', fields: () => [newField('Licence key')] },
  'recovery-code': { label: 'Recovery code', fields: () => [newField('Recovery code')] },
  'secure-note': { label: 'Secure note', fields: () => [] },
};

const isTemplate = (value: string): value is CredentialTemplate => Object.hasOwn(templates, value);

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
          {filled > 0 && 'New password filled in. Change it on the external service before saving.'}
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
  showClassification = true,
}: {
  field: ItemField;
  valueLabel: React.ReactNode;
  generatorLabel: string;
  errors: FieldErrors;
  onChange: (changes: Partial<ItemField>) => void;
  showClassification?: boolean;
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
      {showClassification && (
        <label className="flex min-h-10 items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            aria-label={`Include ${field.label || 'this value'} in password review`}
            checked={field.role === 'password'}
            onChange={(event) =>
              onChange(event.target.checked ? { role: 'password', hidden: true } : { role: 'text' })
            }
            className="size-4 accent-primary"
          />
          Include in password review
        </label>
      )}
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
  initialTemplate,
}: {
  vaultId: string;
  item: VaultItem | undefined;
  close: () => void;
  onSaved?: (item: VaultItem) => void;
  onBack?: () => void;
  initialTemplate?: CredentialTemplate;
}) => {
  const notify = useToast();
  const { saveItem: save } = useVaultData();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [name, setName] = React.useState(item?.name ?? '');
  const [template, setTemplate] = React.useState(item?.template ?? initialTemplate);
  const [customizing, setCustomizing] = React.useState(false);
  const [kind, setKind] = React.useState<ItemKind>(
    item?.kind ?? (initialTemplate ? 'group' : 'single'),
  );
  const [fields, setFields] = React.useState<ItemField[]>(() => {
    const stored = item?.fields.map((field) => ({ ...field }));
    const preset = item?.template ?? initialTemplate;
    if (!preset) return stored ?? templateFields('single');
    const existing = stored ?? [];
    const labels = new Set(existing.map(({ label }) => label.toLocaleLowerCase()));
    const emptySlots = templates[preset]
      .fields()
      .filter(({ label }) => !labels.has(label.toLocaleLowerCase()));
    return [...existing, ...emptySlots];
  });
  const secureNote = template === 'secure-note';
  const compactTemplate = !!template && !customizing;
  const [noteBody, setNoteBody] = React.useState(item?.noteBody ?? '');
  const [showNote, setShowNote] = React.useState(!item?.noteBody);
  const [category, setCategory] = React.useState(item?.category ?? '');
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

  const chooseTemplate = (value: string) => {
    const selected = isTemplate(value) ? value : undefined;
    setTemplate(selected);
    setCustomizing(false);
    setKind(selected ? 'group' : 'single');
    setFields(selected ? templates[selected].fields() : templateFields('single'));
    setErrors({});
  };

  const changeField = (id: string, changes: Partial<ItemField>) => {
    setFields((current) =>
      current.map((field) => (field.id === id ? { ...field, ...changes } : field)),
    );
  };

  const fieldsToSave = secureNote
    ? []
    : template
      ? fields.filter(({ value }) => value.length > 0)
      : fields;
  const validate = (): FieldErrors => {
    const found: FieldErrors = {};
    if (!name.trim()) found['name'] = 'Give the item a name.';

    const seen = new Set<string>();
    for (const field of fieldsToSave) {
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
      fields: fieldsToSave.map((field) => ({
        ...field,
        label: field.label.trim(),
        hidden: field.role === 'password' || field.hidden,
      })),
      ...(template ? { template } : {}),
      ...(secureNote ? { noteBody } : {}),
      category: category.trim(),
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

      {!item && !initialTemplate && (
        <Field label="Template (optional)">
          {(control) => (
            <select
              {...control}
              value={template ?? ''}
              disabled={fields.some(({ value }) => !!value) || !!noteBody}
              onChange={(event) => chooseTemplate(event.target.value)}
              className="min-h-11 rounded-md border border-input bg-surface px-3"
            >
              <option value="">Custom credential</option>
              {Object.entries(templates).map(([id, { label }]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}

      {!item && !template && (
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

      {secureNote ? (
        showNote ? (
          <Field label="Note content (optional)">
            {(control) => (
              <Textarea
                {...control}
                autoComplete="off"
                spellCheck={false}
                rows={7}
                value={noteBody}
                onChange={(event) => setNoteBody(event.target.value)}
              />
            )}
          </Field>
        ) : (
          <Button className="w-fit" variant="secondary" onClick={() => setShowNote(true)}>
            <EyeIcon aria-hidden /> Reveal note to edit
          </Button>
        )
      ) : kind === 'single' ? (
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
                {!compactTemplate && (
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
                )}
                <ValueInput
                  field={field}
                  valueLabel={
                    compactTemplate ? (
                      `${field.label} (optional)`
                    ) : (
                      <>
                        <span className="sr-only">Field {number} </span>Value
                      </>
                    )
                  }
                  generatorLabel={`Generate field ${number} value`}
                  errors={errors}
                  onChange={(changes) => changeField(field.id, changes)}
                  showClassification={!compactTemplate}
                />
                {!compactTemplate && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="-ml-3"
                      aria-pressed={field.hidden}
                      aria-label={`Mask field ${number} value`}
                      disabled={field.role === 'password'}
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
                )}
              </div>
            );
          })}
          {compactTemplate ? (
            <Button variant="secondary" className="w-fit" onClick={() => setCustomizing(true)}>
              Customize fields
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              className="w-fit"
              onClick={() => setFields((current) => [...current, newField()])}
            >
              <PlusIcon aria-hidden />
              Add field
            </Button>
          )}
        </fieldset>
      )}

      {!secureNote && (
        <Field label="Notes" hint="Optional.">
          {(control) => (
            <Textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              {...control}
            />
          )}
        </Field>
      )}
      <Field label="Category (optional)">
        {(control) => (
          <Input
            {...control}
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          />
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
      {fields.some(({ role }) => role === 'password') && (
        <p className="text-sm text-muted-foreground">
          Update the password on the external service, then save the new value here. Generating or
          saving a password in Nithly only updates this record.
        </p>
      )}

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
          {item
            ? 'Save changes'
            : onBack
              ? 'Create and link'
              : secureNote
                ? 'Add secure note'
                : 'Add item'}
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
            Use sample information. Edits stay in this demo until you refresh.
          </DialogDescription>
        </DialogHeader>
        {open && <ItemForm vaultId={vaultId} item={item} close={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
};

export const CreateCredential = ({
  trigger,
  initialTemplate,
  onSaved,
}: {
  trigger: React.ReactElement;
  initialTemplate?: CredentialTemplate;
  onSaved: (item: VaultItem) => void;
}) => {
  const { vaults } = useVaultData();
  const [open, setOpen] = React.useState(false);
  const [selected, setSelected] = React.useState('');
  const vaultId = vaults?.find(({ id }) => id === selected)?.id ?? vaults?.[0]?.id;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {initialTemplate === 'secure-note' ? 'Add secure note' : 'Add credential'}
          </DialogTitle>
          <DialogDescription>Choose where to keep this record.</DialogDescription>
        </DialogHeader>
        {open && vaultId && (
          <>
            <Field label="Vault">
              {(control) => (
                <select
                  {...control}
                  value={vaultId}
                  onChange={(event) => setSelected(event.target.value)}
                  className="min-h-11 rounded-md border border-input bg-surface px-3"
                >
                  {vaults?.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <ItemForm
              vaultId={vaultId}
              item={undefined}
              {...(initialTemplate ? { initialTemplate } : {})}
              onSaved={onSaved}
              close={() => setOpen(false)}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};
