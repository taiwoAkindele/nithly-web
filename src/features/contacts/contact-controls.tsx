// Small controls the contacts screens share.
import { useId, useState } from 'react';
import { Plus } from 'lucide-react';
import { useFetcher } from 'react-router';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { contactLimits } from '@/api/contracts/contracts';
import { CheckField, selectClass } from '@/features/forms/builder-controls';
import { useFeedback } from '@/hooks/use-feedback';
import type { ContactIntent, ContactsResult, ListIntent } from './contact-route';

/** Requests travel as JSON, so an address or a note never ends up in a URL. */
export const sendJson = { method: 'post', encType: 'application/json' } as const;

/** A request with optional parts, as text: React Router's own JSON type allows none. */
export const asJson = (request: ListIntent | ContactIntent) => JSON.stringify(request);

export type Choice = { value: string; label: string };
/** Radix Select reserves '' for "nothing chosen". */
const none = '__none__';

export const ChoiceField = ({
  label,
  value,
  choices,
  onChange,
  hint,
  error,
  disabled = false,
}: {
  label: string;
  value: string;
  choices: readonly Choice[];
  onChange: (value: string) => void;
  hint?: string;
  error?: string | undefined;
  disabled?: boolean;
}) => (
  <Field label={label} {...(hint && { hint })} error={error}>
    {(control) => (
      <Select
        value={value || none}
        disabled={disabled}
        onValueChange={(next) => onChange(next === none ? '' : next)}
      >
        <SelectTrigger {...control} className={selectClass}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {choices.map((choice) => (
            <SelectItem key={choice.value} value={choice.value || none}>
              {choice.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    )}
  </Field>
);

type Tag = { id: string; name: string };

/** Chooses among the workspace's tags, and makes a new one where that is allowed. */
export const TagPicker = ({
  orgId,
  label = 'Tags',
  tags,
  selected,
  onChange,
  canCreate = false,
  max = contactLimits.tags,
  disabled = false,
}: {
  orgId: string;
  label?: string;
  tags: readonly Tag[];
  selected: readonly string[];
  onChange: (tagIds: string[]) => void;
  canCreate?: boolean;
  max?: number;
  disabled?: boolean;
}) => {
  const groupId = useId();
  const creating = useFetcher<ContactsResult>();
  const [text, setText] = useState('');
  useFeedback(creating, { inlineErrors: true });
  const pending = creating.state !== 'idle';
  const name = text.trim();
  const shown = tags.filter(({ id, name: tag }) =>
    name
      ? tag.toLowerCase().includes(name.toLowerCase())
      : tags.length <= 8 || selected.includes(id),
  );
  const exists = tags.some((tag) => tag.name.toLowerCase() === name.toLowerCase());
  const made = creating.data?.tag;
  const [taken, setTaken] = useState<string | null>(null);
  // A tag just made is chosen straight away, once.
  if (made && !pending && taken !== made.id) {
    setTaken(made.id);
    setText('');
    if (!selected.includes(made.id)) onChange([...selected, made.id]);
  }
  const error =
    pending || !name
      ? undefined
      : (creating.data?.fields?.['name'] ?? creating.data?.error?.message);
  return (
    <fieldset className="space-y-3" aria-describedby={`${groupId}-count`}>
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <Field
        label={<span className="sr-only">{canCreate ? 'Find or add a tag' : 'Find a tag'}</span>}
        error={error}
      >
        {(control) => (
          <Input
            {...control}
            value={text}
            placeholder={canCreate ? 'Find or add a tag' : 'Find a tag'}
            maxLength={contactLimits.tagName}
            disabled={disabled}
            autoComplete="off"
            onChange={(event) => setText(event.target.value)}
            // Enter here would send the form the picker sits in.
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.preventDefault();
            }}
          />
        )}
      </Field>
      {canCreate && name && !exists && (
        <Button
          size="sm"
          variant="secondary"
          className="max-w-full"
          disabled={disabled || pending}
          onClick={() =>
            void creating.submit({ intent: 'create-tag', input: { name } } satisfies ListIntent, {
              ...sendJson,
              action: `/organizations/${orgId}/contacts`,
            })
          }
        >
          <Plus aria-hidden />
          <span className="truncate">{pending ? 'Adding…' : `Add “${name}”`}</span>
        </Button>
      )}
      {shown.length > 0 && (
        <div className="max-h-48 space-y-2.5 overflow-y-auto py-0.5 pl-0.5">
          {shown.map((tag) => (
            <CheckField
              key={tag.id}
              label={tag.name}
              checked={selected.includes(tag.id)}
              disabled={disabled || (selected.length >= max && !selected.includes(tag.id))}
              onChange={(checked) =>
                onChange(
                  checked ? [...selected, tag.id] : selected.filter((item) => item !== tag.id),
                )
              }
            />
          ))}
        </div>
      )}
      <p id={`${groupId}-count`} className="text-sm text-muted-foreground" role="status">
        {tags.length === 0 && !canCreate
          ? 'This workspace has no tags yet.'
          : shown.length === 0 && name
            ? 'No tag matches.'
            : `${selected.length.toLocaleString()} chosen${tags.length > 8 && !name ? '. Type to find more.' : '.'}`}
      </p>
    </fieldset>
  );
};
