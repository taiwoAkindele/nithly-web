import { useId, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Plus, Trash2 } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  formLimits,
  publishProblems,
  retentionDefaults,
  sensitiveDataGuidance,
  type FieldType,
  type FormDraft,
  type FormDraftInput,
  type FormProblem,
  type LawfulBasis,
} from './contracts';

type DraftField = FormDraftInput['fields'][number];
type Draft = FormDraftInput;
const selectClass = 'h-(--control-min-height) w-full border-input text-base';

/** A copy with an optional setting changed, or left out when there is no value. */
const setOptional = <T extends object, K extends keyof T>(
  value: T,
  key: K,
  next: T[K] | undefined,
): T => {
  const copy = { ...value };
  if (next === undefined) Reflect.deleteProperty(copy, key);
  else copy[key] = next;
  return copy;
};

/** A reference for something added in the browser; the server gives it a real identifier. */
export const newRef = () => `new_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;

export const fieldTypeLabels: Record<FieldType, string> = {
  short_text: 'Short answer',
  long_text: 'Paragraph',
  email: 'Email',
  phone: 'Phone number',
  number: 'Number',
  single_choice: 'Dropdown',
  multiple_choice: 'Checkboxes',
};

const blankField = (type: FieldType): DraftField => {
  const base = { id: newRef(), label: '', required: false };
  switch (type) {
    case 'short_text':
      return { ...base, type, maxLength: formLimits.shortText };
    case 'long_text':
      return { ...base, type, maxLength: formLimits.longText };
    case 'number':
      return { ...base, type, integer: false };
    case 'single_choice':
    case 'multiple_choice':
      return {
        ...base,
        type,
        options: [
          { id: newRef(), label: 'Option 1' },
          { id: newRef(), label: 'Option 2' },
        ],
      };
    default:
      return { ...base, type };
  }
};

const storedLike = (prefix: 'fld' | 'opt', ref: string) =>
  ref.startsWith('new_') ? `${prefix}_${ref.slice(4).padEnd(16, '0').slice(0, 16)}` : ref;

/**
 * What stands between this draft and publishing, checked in the browser with the server's own
 * rules. Fields added since the last save are given stand-in identifiers for the check.
 */
export const problemsFor = (draft: Draft): FormProblem[] => {
  const back = new Map<string, string>();
  const fields = draft.fields.map((field) => {
    const stand = storedLike('fld', field.id);
    back.set(stand, field.id);
    return 'options' in field
      ? {
          ...field,
          id: stand,
          options: field.options.map((option) => ({ ...option, id: storedLike('opt', option.id) })),
        }
      : { ...field, id: stand };
  });
  const candidate = {
    ...draft,
    fields,
    emailFieldId: draft.emailFieldId === null ? null : storedLike('fld', draft.emailFieldId),
  };
  return publishProblems(candidate as FormDraft).map((problem) => ({
    ...problem,
    fieldId: problem.fieldId === null ? null : (back.get(problem.fieldId) ?? problem.fieldId),
  }));
};

/** A whole-number input that keeps what is typed and reports a number, or nothing. */
const NumberField = ({
  label,
  value,
  onChange,
  disabled,
  integer = true,
  hint,
}: {
  label: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  disabled: boolean;
  integer?: boolean;
  hint?: string;
}) => {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  return (
    <Field label={label} {...(hint && { hint })}>
      {(control) => (
        <Input
          {...control}
          inputMode={integer ? 'numeric' : 'decimal'}
          value={text}
          disabled={disabled}
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            const parsed = Number(next);
            onChange(
              next.trim() === '' ||
                !Number.isFinite(parsed) ||
                (integer && !Number.isInteger(parsed))
                ? undefined
                : parsed,
            );
          }}
        />
      )}
    </Field>
  );
};

const CheckField = ({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled: boolean;
}) => {
  const checkId = useId();
  return (
    <div className="flex items-center gap-3">
      <Checkbox
        id={checkId}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onChange(next === true)}
      />
      <Label htmlFor={checkId} className="font-normal">
        {label}
      </Label>
    </div>
  );
};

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

const FieldEditor = ({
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

const Section = ({
  id,
  title,
  children,
  aside,
}: {
  id: string;
  title: string;
  children: ReactNode;
  aside?: ReactNode;
}) => (
  <section aria-labelledby={id} className="space-y-3">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {aside}
    </div>
    {children}
  </section>
);

const panel = 'space-y-4 rounded-md border border-divider bg-surface p-4 sm:p-5';

/** Editing the questions and wording of a draft. Nothing here is saved until Save draft. */
export const FormBuilder = ({
  draft,
  onChange,
  problems,
  disabled,
  openField,
  onOpenField,
}: {
  draft: Draft;
  onChange: (draft: Draft) => void;
  problems: FormProblem[];
  disabled: boolean;
  openField: string | null;
  onOpenField: (fieldId: string | null) => void;
}) => {
  const optionCount = draft.fields.reduce(
    (total, field) => total + ('options' in field ? field.options.length : 0),
    0,
  );
  const emailFields = draft.fields.filter((field) => field.type === 'email');
  const setField = (index: number, field: DraftField) =>
    onChange({ ...draft, fields: draft.fields.map((item, at) => (at === index ? field : item)) });

  return (
    <div className="space-y-10">
      <Section id="form-wording" title="Wording">
        <div className={panel}>
          <Field label="Title" hint="The heading people see.">
            {(control) => (
              <Input
                {...control}
                value={draft.title}
                maxLength={formLimits.title}
                disabled={disabled}
                onChange={(event) => onChange({ ...draft, title: event.target.value })}
              />
            )}
          </Field>
          <Field label="Introduction" hint="Optional. A sentence or two under the title.">
            {(control) => (
              <Textarea
                {...control}
                value={draft.intro ?? ''}
                maxLength={formLimits.intro}
                disabled={disabled}
                onChange={(event) => {
                  onChange(setOptional(draft, 'intro', event.target.value || undefined));
                }}
              />
            )}
          </Field>
          <Field
            label="After submitting"
            hint="The message people see once their response is saved."
          >
            {(control) => (
              <Textarea
                {...control}
                value={draft.successMessage}
                maxLength={formLimits.successMessage}
                disabled={disabled}
                onChange={(event) => onChange({ ...draft, successMessage: event.target.value })}
              />
            )}
          </Field>
        </div>
      </Section>
      <Section
        id="form-questions"
        title="Questions"
        aside={
          <span className="text-sm text-muted-foreground">
            {draft.fields.length.toLocaleString()} of {formLimits.fields.toLocaleString()}
          </span>
        }
      >
        <Alert variant="info" title="Collect only what you need">
          {sensitiveDataGuidance}
        </Alert>
        {draft.fields.length === 0 ? (
          <p className="text-sm text-muted-foreground">No questions yet. Add the first one.</p>
        ) : (
          <ol className="space-y-3">
            {draft.fields.map((field, index) => (
              <FieldEditor
                key={field.id}
                field={field}
                index={index}
                count={draft.fields.length}
                open={openField === field.id}
                onToggle={() => onOpenField(openField === field.id ? null : field.id)}
                onChange={(next) => setField(index, next)}
                onMove={(offset) => {
                  const fields = [...draft.fields];
                  const [moved] = fields.splice(index, 1);
                  if (!moved) return;
                  fields.splice(index + offset, 0, moved);
                  onChange({ ...draft, fields });
                }}
                onRemove={() =>
                  onChange({
                    ...draft,
                    fields: draft.fields.filter((item) => item.id !== field.id),
                    emailFieldId: draft.emailFieldId === field.id ? null : draft.emailFieldId,
                  })
                }
                problems={problems
                  .filter((problem) => problem.fieldId === field.id)
                  .map(({ message }) => message)}
                disabled={disabled}
                roomForOptions={optionCount < formLimits.totalOptions}
              />
            ))}
          </ol>
        )}
        {!disabled && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={draft.fields.length >= formLimits.fields}
              >
                <Plus aria-hidden /> Add question
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {(Object.keys(fieldTypeLabels) as FieldType[]).map((type) => (
                <DropdownMenuItem
                  key={type}
                  onSelect={() => {
                    const field = blankField(type);
                    onChange({
                      ...draft,
                      fields: [...draft.fields, field],
                      ...(type === 'email' &&
                        draft.emailFieldId === null && { emailFieldId: field.id }),
                    });
                    onOpenField(field.id);
                  }}
                >
                  {fieldTypeLabels[type]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </Section>
      <Section id="form-respondent" title="Who responded">
        <div className={panel}>
          <Field
            label="Email question"
            hint="The answer that identifies the person, used to find their responses when they ask. Only Email questions can be chosen."
          >
            {(control) => (
              <Select
                value={draft.emailFieldId ?? '__none__'}
                disabled={disabled}
                onValueChange={(value) =>
                  onChange({ ...draft, emailFieldId: value === '__none__' ? null : value })
                }
              >
                <SelectTrigger {...control} className={selectClass}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">None</SelectItem>
                  {emailFields.map((field) => (
                    <SelectItem key={field.id} value={field.id}>
                      {field.label || 'Untitled question'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
        </div>
      </Section>
    </div>
  );
};

export const lawfulBasisLabels: Record<LawfulBasis, string> = {
  consent: 'Consent',
  contract: 'Contract',
  legal_obligation: 'Legal obligation',
  vital_interests: 'Vital interests',
  public_interest: 'Public interest or official authority',
  legitimate_interests: 'Legitimate interests',
};

const retentionChoices = [30, 90, 180, 365, 730] as const;

/** The privacy settings of a draft: why the data is collected and how long it is kept. */
export const PrivacyEditor = ({
  draft,
  onChange,
  disabled,
}: {
  draft: Draft;
  onChange: (draft: Draft) => void;
  disabled: boolean;
}) => {
  const { privacy } = draft;
  const setPrivacy = (changes: Partial<Draft['privacy']>) =>
    onChange({ ...draft, privacy: { ...privacy, ...changes } });
  const [policyText, setPolicyText] = useState(privacy.policyUrl ?? '');
  const policyValid = policyText === '' || /^https:\/\/[^\s<>"]+$/.test(policyText);

  return (
    <div className={panel}>
      <Field label="Purpose" hint="Why you’re collecting this information, in plain words.">
        {(control) => (
          <Textarea
            {...control}
            value={privacy.purpose}
            maxLength={formLimits.purpose}
            disabled={disabled}
            onChange={(event) => setPrivacy({ purpose: event.target.value })}
          />
        )}
      </Field>
      <Field
        label="Lawful basis"
        hint="Under the Nigeria Data Protection Act 2023. Ask your adviser if you’re unsure which applies."
      >
        {(control) => (
          <Select
            value={privacy.lawfulBasis ?? ''}
            disabled={disabled}
            onValueChange={(value) => setPrivacy({ lawfulBasis: value as LawfulBasis })}
          >
            <SelectTrigger {...control} className={selectClass}>
              <SelectValue placeholder="Choose a lawful basis" />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(lawfulBasisLabels) as LawfulBasis[]).map((basis) => (
                <SelectItem key={basis} value={basis}>
                  {lawfulBasisLabels[basis]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <Field
        label="Privacy notice"
        hint="Shown under the questions: who collects this, why, and how to ask about it."
      >
        {(control) => (
          <Textarea
            {...control}
            value={privacy.notice}
            maxLength={formLimits.notice}
            disabled={disabled}
            onChange={(event) => setPrivacy({ notice: event.target.value })}
          />
        )}
      </Field>
      <Field
        label="Privacy policy link"
        hint="Optional. A page on your website starting with https://."
        error={policyValid ? undefined : 'Enter a link that starts with https://.'}
      >
        {(control) => (
          <Input
            {...control}
            type="url"
            inputMode="url"
            autoCapitalize="none"
            spellCheck={false}
            value={policyText}
            maxLength={2048}
            disabled={disabled}
            onChange={(event) => {
              const next = event.target.value.trim();
              setPolicyText(next);
              if (next === '') setPrivacy({ policyUrl: null });
              else if (/^https:\/\/[^\s<>"]+$/.test(next)) setPrivacy({ policyUrl: next });
            }}
          />
        )}
      </Field>
      <Field
        label="Keep responses for"
        hint={`After this, responses are deleted. Unless your workspace sets its own, the default is ${retentionDefaults.acceptedDays} days.`}
      >
        {(control) => (
          <Select
            value={privacy.retentionDays === null ? 'default' : String(privacy.retentionDays)}
            disabled={disabled}
            onValueChange={(value) =>
              setPrivacy({ retentionDays: value === 'default' ? null : Number(value) })
            }
          >
            <SelectTrigger {...control} className={selectClass}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="default">Workspace default</SelectItem>
              {[
                ...new Set([
                  ...retentionChoices,
                  ...(privacy.retentionDays ? [privacy.retentionDays] : []),
                ]),
              ]
                .sort((a, b) => a - b)
                .map((days) => (
                  <SelectItem key={days} value={String(days)}>
                    {days.toLocaleString()} days
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <div className="space-y-4 border-t border-divider pt-4">
        <CheckField
          label="Ask for marketing consent"
          checked={privacy.marketingConsent !== null}
          disabled={disabled}
          onChange={(checked) =>
            setPrivacy({ marketingConsent: checked ? { purpose: '', wording: '' } : null })
          }
        />
        {privacy.marketingConsent && (
          <>
            <p className="text-sm text-muted-foreground">
              People see an unticked box. They don’t have to tick it to submit, and the exact
              wording is kept with each consent.
            </p>
            <Field label="What it’s for" hint="Such as Product news and offers.">
              {(control) => (
                <Input
                  {...control}
                  value={privacy.marketingConsent?.purpose ?? ''}
                  maxLength={formLimits.purpose}
                  disabled={disabled}
                  onChange={(event) =>
                    setPrivacy({
                      marketingConsent: {
                        purpose: event.target.value,
                        wording: privacy.marketingConsent?.wording ?? '',
                      },
                    })
                  }
                />
              )}
            </Field>
            <Field label="Wording beside the box">
              {(control) => (
                <Textarea
                  {...control}
                  value={privacy.marketingConsent?.wording ?? ''}
                  maxLength={formLimits.consentWording}
                  disabled={disabled}
                  onChange={(event) =>
                    setPrivacy({
                      marketingConsent: {
                        purpose: privacy.marketingConsent?.purpose ?? '',
                        wording: event.target.value,
                      },
                    })
                  }
                />
              )}
            </Field>
          </>
        )}
      </div>
    </div>
  );
};
