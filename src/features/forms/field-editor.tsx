// Editing one question: its wording, its kind's rules and its options.
import { useId } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formLimits, type ContactProperty } from '@/api/contracts/contracts';
import {
  fieldTypeLabels,
  newRef,
  propertiesFor,
  propertyLabel,
  setOptional,
  type DraftField,
} from './form-draft';
import { CheckField, NumberField, selectClass } from './builder-controls';

const OptionsEditor = ({
  field,
  onChange,
  disabled,
  roomForMore,
}: {
  field: Extract<DraftField, { options: unknown }>;
  onChange: (field: DraftField) => void;
  disabled: boolean;
  roomForMore: boolean;
}) => (
  <fieldset className="space-y-2">
    <legend className="mb-2 text-sm font-semibold">Options</legend>
    <ol className="space-y-2">
      {field.options.map((option, index) => (
        <li key={option.id} className="flex items-center gap-2">
          <Input
            aria-label={`Option ${index + 1}`}
            value={option.label}
            maxLength={formLimits.optionLabel}
            disabled={disabled}
            onChange={(event) =>
              onChange({
                ...field,
                options: field.options.map((item) =>
                  item.id === option.id ? { ...item, label: event.target.value } : item,
                ),
              })
            }
          />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="size-9 shrink-0 px-0"
            aria-label={`Remove option ${index + 1}`}
            disabled={disabled}
            onClick={() =>
              onChange({ ...field, options: field.options.filter((item) => item.id !== option.id) })
            }
          >
            <Trash2 aria-hidden />
          </Button>
        </li>
      ))}
    </ol>
    <Button
      type="button"
      size="sm"
      variant="secondary"
      disabled={disabled || !roomForMore || field.options.length >= formLimits.options}
      onClick={() =>
        onChange({
          ...field,
          options: [
            ...field.options,
            { id: newRef(), label: `Option ${field.options.length + 1}` },
          ],
        })
      }
    >
      <Plus aria-hidden /> Add option
    </Button>
  </fieldset>
);

/** The settings particular to each kind of question. */
const FieldRules = ({
  field,
  onChange,
  disabled,
  roomForOptions,
}: {
  field: DraftField;
  onChange: (field: DraftField) => void;
  disabled: boolean;
  roomForOptions: boolean;
}) => {
  switch (field.type) {
    case 'short_text':
    case 'long_text': {
      const limit = field.type === 'short_text' ? formLimits.shortText : formLimits.longText;
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            label="Minimum characters"
            value={field.minLength}
            disabled={disabled}
            onChange={(minLength) => {
              onChange(setOptional(field, 'minLength', minLength));
            }}
          />
          <NumberField
            label="Maximum characters"
            hint={`Up to ${limit.toLocaleString()}.`}
            value={field.maxLength}
            disabled={disabled}
            onChange={(maxLength) => onChange({ ...field, maxLength: maxLength ?? limit })}
          />
        </div>
      );
    }
    case 'number':
      return (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberField
              label="Smallest allowed"
              integer={false}
              value={field.min}
              disabled={disabled}
              onChange={(min) => {
                onChange(setOptional(field, 'min', min));
              }}
            />
            <NumberField
              label="Largest allowed"
              integer={false}
              value={field.max}
              disabled={disabled}
              onChange={(max) => {
                onChange(setOptional(field, 'max', max));
              }}
            />
          </div>
          <CheckField
            label="Whole numbers only"
            checked={field.integer}
            disabled={disabled}
            onChange={(integer) => onChange({ ...field, integer })}
          />
        </div>
      );
    case 'single_choice':
      return (
        <OptionsEditor
          field={field}
          onChange={onChange}
          disabled={disabled}
          roomForMore={roomForOptions}
        />
      );
    case 'multiple_choice':
      return (
        <div className="space-y-4">
          <OptionsEditor
            field={field}
            onChange={onChange}
            disabled={disabled}
            roomForMore={roomForOptions}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberField
              label="Choose at least"
              value={field.minSelected}
              disabled={disabled}
              onChange={(minSelected) => {
                onChange(setOptional(field, 'minSelected', minSelected));
              }}
            />
            <NumberField
              label="Choose at most"
              value={field.maxSelected}
              disabled={disabled}
              onChange={(maxSelected) => {
                onChange(setOptional(field, 'maxSelected', maxSelected));
              }}
            />
          </div>
        </div>
      );
    default:
      return null;
  }
};

/** Where an answer goes on the person's contact, if anywhere. */
export type SavesTo = {
  /** For an email question: whether it identifies the person. */
  identifies: boolean;
  onIdentifies: (identifies: boolean) => void;
  property: ContactProperty | null;
  /** Null while the server doesn't keep contacts yet. */
  onProperty: ((property: ContactProperty | null) => void) | null;
  /** Properties other questions already fill. */
  taken: ReadonlySet<ContactProperty>;
};

const notSaved = '__none__';

const SavesToField = ({
  field,
  savesTo,
  disabled,
}: {
  field: DraftField;
  savesTo: SavesTo;
  disabled: boolean;
}) => {
  if (field.type === 'email') {
    return (
      <div className="space-y-2">
        <CheckField
          label="Use this email to identify the person"
          checked={savesTo.identifies}
          disabled={disabled}
          onChange={savesTo.onIdentifies}
        />
        <p className="text-sm text-muted-foreground">
          Their responses are kept together under this address, and found by it when they ask.
        </p>
      </div>
    );
  }
  const choices = propertiesFor(field.type);
  const { onProperty } = savesTo;
  if (choices.length === 0 || !onProperty) return null;
  return (
    <Field
      label="Save to contact"
      hint="Fills this detail on the person’s contact. It never replaces what your team entered."
    >
      {(control) => (
        <Select
          value={savesTo.property ?? notSaved}
          disabled={disabled}
          onValueChange={(value) =>
            onProperty(choices.find(({ key }) => key === value)?.key ?? null)
          }
        >
          <SelectTrigger {...control} className={selectClass}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={notSaved}>Not saved to the contact</SelectItem>
            {choices.map(({ key, label }) => {
              const taken = key !== savesTo.property && savesTo.taken.has(key);
              return (
                <SelectItem key={key} value={key} disabled={taken}>
                  {label}
                  {taken && ' (another question)'}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
};

/** Said under the question's name, so what a form collects can be read without opening it. */
const savesToText = (savesTo: SavesTo) => {
  if (savesTo.identifies) return ' · Identifies the person';
  return savesTo.property ? ` · Saves to ${propertyLabel(savesTo.property)}` : '';
};

export const FieldEditor = ({
  field,
  index,
  count,
  open,
  onToggle,
  onChange,
  onMove,
  onRemove,
  problems,
  disabled,
  roomForOptions,
  savesTo,
}: {
  field: DraftField;
  index: number;
  count: number;
  open: boolean;
  onToggle: () => void;
  onChange: (field: DraftField) => void;
  onMove: (offset: -1 | 1) => void;
  onRemove: () => void;
  problems: string[];
  disabled: boolean;
  roomForOptions: boolean;
  savesTo: SavesTo;
}) => {
  const bodyId = useId();
  const name = field.label || 'Untitled question';
  return (
    <li
      className={cn(
        'rounded-md border bg-surface',
        problems.length > 0 ? 'border-destructive' : 'border-divider',
      )}
    >
      <div className="flex items-center gap-2 p-2 pl-4">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={onToggle}
          className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
        >
          <ChevronDown
            aria-hidden
            className={cn(
              'size-4 shrink-0 text-muted-foreground transition-transform',
              open && 'rotate-180',
            )}
          />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">
              {index + 1}. {name}
            </span>
            <span className="text-xs text-muted-foreground">
              {fieldTypeLabels[field.type]}
              {field.required && ' · Required'}
              {savesToText(savesTo)}
              {problems.length > 0 && ' · Needs attention'}
            </span>
          </span>
        </button>
        {!disabled && (
          <div className="flex shrink-0 gap-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="size-9 px-0"
              aria-label={`Move ${name} up`}
              disabled={index === 0}
              onClick={() => onMove(-1)}
            >
              <ArrowUp aria-hidden />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="size-9 px-0"
              aria-label={`Move ${name} down`}
              disabled={index === count - 1}
              onClick={() => onMove(1)}
            >
              <ArrowDown aria-hidden />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="size-9 px-0"
              aria-label={`Remove ${name}`}
              onClick={onRemove}
            >
              <Trash2 aria-hidden />
            </Button>
          </div>
        )}
      </div>
      {open && (
        <div id={bodyId} className="space-y-4 border-t border-divider p-4 sm:p-5">
          {problems.length > 0 && (
            <ul className="space-y-1 text-sm font-medium text-destructive">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}
          <Field label="Question">
            {(control) => (
              <Input
                {...control}
                value={field.label}
                maxLength={formLimits.label}
                disabled={disabled}
                onChange={(event) => onChange({ ...field, label: event.target.value })}
              />
            )}
          </Field>
          <Field label="Help text" hint="Optional. Shown under the question.">
            {(control) => (
              <Input
                {...control}
                value={field.help ?? ''}
                maxLength={formLimits.help}
                disabled={disabled}
                onChange={(event) => {
                  onChange(setOptional(field, 'help', event.target.value || undefined));
                }}
              />
            )}
          </Field>
          {'placeholder' in field || !('options' in field) ? (
            <Field label="Placeholder" hint="Optional. An example answer shown in the empty box.">
              {(control) => (
                <Input
                  {...control}
                  value={'placeholder' in field ? (field.placeholder ?? '') : ''}
                  maxLength={formLimits.placeholder}
                  disabled={disabled}
                  onChange={(event) => {
                    if ('options' in field) return;
                    onChange(setOptional(field, 'placeholder', event.target.value || undefined));
                  }}
                />
              )}
            </Field>
          ) : null}
          <CheckField
            label="Required"
            checked={field.required}
            disabled={disabled}
            onChange={(required) => onChange({ ...field, required })}
          />
          <SavesToField field={field} savesTo={savesTo} disabled={disabled} />
          <FieldRules
            field={field}
            onChange={onChange}
            disabled={disabled}
            roomForOptions={roomForOptions}
          />
        </div>
      )}
    </li>
  );
};
