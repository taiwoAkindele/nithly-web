// The Build tab: the question list, adding questions, and the form's wording.
import { type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  contactPropertyList,
  formLimits,
  sensitiveDataGuidance,
  type ContactProperty,
  type FieldType,
  type FormProblem,
} from '@/api/contracts/contracts';
import {
  blankField,
  fieldTypeLabels,
  setOptional,
  type Draft,
  type DraftField,
  type Mapping,
} from './form-draft';
import { panel } from './builder-controls';
import { FieldEditor } from './field-editor';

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

/** Editing the questions and wording of a draft. Nothing here is saved until Save draft. */
export const FormBuilder = ({
  draft,
  mapping,
  onChange,
  problems,
  disabled,
  openField,
  onOpenField,
}: {
  draft: Draft;
  /** What questions save to on a contact; null while the server doesn't keep contacts yet. */
  mapping: Mapping | null;
  onChange: (draft: Draft, mapping?: Mapping) => void;
  problems: FormProblem[];
  disabled: boolean;
  openField: string | null;
  onOpenField: (fieldId: string | null) => void;
}) => {
  const optionCount = draft.fields.reduce(
    (total, field) => total + ('options' in field ? field.options.length : 0),
    0,
  );
  const taken = new Set(Object.values(mapping ?? {}));
  /** The mapping with one question's property changed, or cleared. */
  const mapped = (fieldId: string, property: ContactProperty | null): Mapping => {
    const rest = Object.entries(mapping ?? {}).filter(([key]) => key !== fieldId);
    return Object.fromEntries(property ? [...rest, [fieldId, property]] : rest);
  };
  const add = (field: DraftField, property: ContactProperty | null) => {
    onChange(
      {
        ...draft,
        fields: [...draft.fields, field],
        ...(field.type === 'email' && draft.emailFieldId === null && { emailFieldId: field.id }),
      },
      mapping && property ? mapped(field.id, property) : undefined,
    );
    onOpenField(field.id);
  };
  const addOfType = (type: FieldType) =>
    // A phone question holds the person's phone number; its type alone says so.
    add(blankField(type), type === 'phone' && !taken.has('phone') ? 'phone' : null);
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
                  onChange(
                    {
                      ...draft,
                      fields: draft.fields.filter((item) => item.id !== field.id),
                      emailFieldId: draft.emailFieldId === field.id ? null : draft.emailFieldId,
                    },
                    mapping ? mapped(field.id, null) : undefined,
                  )
                }
                savesTo={{
                  identifies: draft.emailFieldId === field.id,
                  onIdentifies: (identifies) =>
                    onChange({ ...draft, emailFieldId: identifies ? field.id : null }),
                  property: mapping?.[field.id] ?? null,
                  onProperty:
                    mapping && ((property) => onChange(draft, mapped(field.id, property))),
                  taken,
                }}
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
              {mapping && (
                <>
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Contact details</DropdownMenuLabel>
                    <DropdownMenuItem
                      disabled={draft.emailFieldId !== null}
                      onSelect={() =>
                        add(
                          { ...blankField('email'), label: 'Email address', required: true },
                          null,
                        )
                      }
                    >
                      Email address
                    </DropdownMenuItem>
                    {contactPropertyList.map(({ key, label, from }) => (
                      <DropdownMenuItem
                        key={key}
                        disabled={taken.has(key)}
                        onSelect={() => add({ ...blankField(from), label }, key)}
                      >
                        {label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuGroup>
                {mapping && <DropdownMenuLabel>Other questions</DropdownMenuLabel>}
                {(Object.keys(fieldTypeLabels) as FieldType[]).map((type) => (
                  <DropdownMenuItem key={type} onSelect={() => addOfType(type)}>
                    {fieldTypeLabels[type]}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </Section>
    </div>
  );
};
