// A form draft in the browser: new questions, their defaults, and what blocks publishing.
import {
  contactPropertyList,
  formLimits,
  mappingProblems,
  publishProblems,
  type ContactProperty,
  type FieldType,
  type FormDraft,
  type FormDraftInput,
  type FormProblem,
} from '@/api/contracts/contracts';

/** Which question fills which contact property, while editing: questions may be new. */
export type Mapping = Record<string, ContactProperty>;
export type DraftField = FormDraftInput['fields'][number];
export type Draft = FormDraftInput;

/** A copy with an optional setting changed, or left out when there is no value. */
export const setOptional = <T extends object, K extends keyof T>(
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

export const propertyLabel = (property: ContactProperty) =>
  contactPropertyList.find(({ key }) => key === property)?.label ?? property;

/** The contact properties a type of question can fill. */
export const propertiesFor = (type: FieldType) =>
  contactPropertyList.filter(({ from }) => from === type);

export const blankField = (type: FieldType): DraftField => {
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
export const problemsFor = (draft: Draft, mapping: Mapping = {}): FormProblem[] => {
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
  const problems = publishProblems(candidate as FormDraft).map((problem) => ({
    ...problem,
    fieldId: problem.fieldId === null ? null : (back.get(problem.fieldId) ?? problem.fieldId),
  }));
  return [...problems, ...mappingProblems(mapping, draft.fields)];
};
