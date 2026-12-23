import { useId, useState, type FormEvent } from 'react';
import { CircleAlertIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { answerMessage, type FormDraftInput } from '@/api/contracts/contracts';

type DraftField = FormDraftInput['fields'][number];
export type PreviewAnswers = Record<string, string | string[]>;

/** What the server's answer codes mean; shared with the hosted page. */
export { answerMessage };

const textValue = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : '';

const PreviewField = ({
  field,
  value,
  error,
  disabled,
  onChange,
}: {
  field: DraftField;
  value: string | string[] | undefined;
  error: string | undefined;
  disabled: boolean;
  onChange: (value: string | string[]) => void;
}) => {
  const groupId = useId();
  const label = (
    <>
      {field.label || <span className="text-muted-foreground">Untitled question</span>}
      {field.required && <span className="font-normal text-muted-foreground"> (required)</span>}
    </>
  );
  const placeholder = 'placeholder' in field ? field.placeholder : undefined;

  if (field.type === 'multiple_choice') {
    const chosen = Array.isArray(value) ? value : [];
    return (
      <fieldset
        className="flex flex-col gap-2"
        aria-describedby={
          [field.help && `${groupId}-hint`, error && `${groupId}-error`]
            .filter(Boolean)
            .join(' ') || undefined
        }
      >
        <legend className="mb-2 text-sm font-semibold">{label}</legend>
        {field.help && (
          <p id={`${groupId}-hint`} className="-mt-1 text-sm text-muted-foreground">
            {field.help}
          </p>
        )}
        {field.options.length === 0 && (
          <p className="text-sm text-muted-foreground">No options yet.</p>
        )}
        {field.options.map((option) => (
          <div key={option.id} className="flex items-center gap-3">
            <Checkbox
              id={`${groupId}-${option.id}`}
              checked={chosen.includes(option.id)}
              disabled={disabled}
              {...(error && { 'aria-invalid': true })}
              onCheckedChange={(checked) =>
                onChange(
                  checked === true
                    ? [...chosen, option.id]
                    : chosen.filter((item) => item !== option.id),
                )
              }
            />
            <Label htmlFor={`${groupId}-${option.id}`} className="font-normal">
              {option.label || 'Untitled option'}
            </Label>
          </div>
        ))}
        {error && (
          <p
            id={`${groupId}-error`}
            className="flex items-start gap-1.5 text-sm font-medium text-destructive"
          >
            <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            {error}
          </p>
        )}
      </fieldset>
    );
  }

  return (
    <Field label={label} hint={field.help || undefined} error={error}>
      {(control) => {
        switch (field.type) {
          case 'long_text':
            return (
              <Textarea
                {...control}
                value={textValue(value)}
                placeholder={placeholder}
                maxLength={field.maxLength}
                disabled={disabled}
                onChange={(event) => onChange(event.target.value)}
              />
            );
          case 'single_choice':
            return (
              <Select value={textValue(value)} onValueChange={onChange} disabled={disabled}>
                <SelectTrigger
                  {...control}
                  className="h-(--control-min-height) w-full border-input text-base"
                >
                  <SelectValue placeholder="Choose one" />
                </SelectTrigger>
                <SelectContent>
                  {field.options.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.label || 'Untitled option'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            );
          default:
            return (
              <Input
                {...control}
                value={textValue(value)}
                placeholder={placeholder}
                disabled={disabled}
                {...(field.type === 'email' && { type: 'email', autoComplete: 'email' })}
                {...(field.type === 'phone' && { type: 'tel', autoComplete: 'tel' })}
                {...(field.type === 'number' && { inputMode: 'decimal' as const })}
                {...(field.type === 'short_text' && { maxLength: field.maxLength })}
                onChange={(event) => onChange(event.target.value)}
              />
            );
        }
      }}
    </Field>
  );
};

/**
 * The form as people will see it, drawn from a draft. It is only ever shown inside the dashboard:
 * a draft never becomes public to be previewed. With `onSubmit` it sends test responses.
 */
export const FormPreview = ({
  draft,
  policyUrl,
  onSubmit,
  pending = false,
  errors = {},
  submitLabel = 'Submit',
  disabledReason,
  headingLevel = 'h2',
}: {
  draft: FormDraftInput;
  /** The privacy policy the form links to, if any is known. */
  policyUrl: string | null;
  onSubmit?: (answers: PreviewAnswers, marketingConsent: boolean) => void;
  pending?: boolean;
  /** Messages by field id, from the last test response. */
  errors?: Record<string, string>;
  submitLabel?: string;
  /** Why sending isn't possible right now, shown beside the button. */
  disabledReason?: string | undefined;
  /** h3 where the preview sits inside a titled section. */
  headingLevel?: 'h2' | 'h3';
}) => {
  const [answers, setAnswers] = useState<PreviewAnswers>({});
  const [consent, setConsent] = useState(false);
  const consentId = useId();
  const reasonId = useId();
  const marketing = draft.privacy.marketingConsent;
  const Heading = headingLevel;
  const canSend = Boolean(onSubmit) && !disabledReason && !pending;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (canSend) onSubmit?.(answers, consent);
  };

  return (
    <form
      noValidate
      onSubmit={submit}
      className="space-y-6"
      aria-label={`Preview of ${draft.title || 'this form'}`}
    >
      <div className="space-y-2">
        <Heading className="text-lg font-semibold wrap-anywhere">
          {draft.title || <span className="text-muted-foreground">Untitled form</span>}
        </Heading>
        {draft.intro && <p className="whitespace-pre-line text-muted-foreground">{draft.intro}</p>}
      </div>
      {draft.fields.length === 0 && (
        <p className="text-sm text-muted-foreground">Add a question to see it here.</p>
      )}
      {draft.fields.map((field) => (
        <PreviewField
          key={field.id}
          field={field}
          value={answers[field.id]}
          error={errors[field.id]}
          disabled={pending}
          onChange={(value) => setAnswers((current) => ({ ...current, [field.id]: value }))}
        />
      ))}
      {marketing && (
        <div className="flex items-start gap-3">
          <Checkbox
            id={consentId}
            checked={consent}
            disabled={pending}
            className="mt-0.5"
            onCheckedChange={(checked) => setConsent(checked === true)}
          />
          <Label htmlFor={consentId} className="font-normal leading-snug">
            {marketing.wording || <span className="text-muted-foreground">Consent wording</span>}
          </Label>
        </div>
      )}
      <div className="space-y-2 border-t border-divider pt-4 text-sm text-muted-foreground">
        {draft.privacy.notice ? (
          <p className="whitespace-pre-line">{draft.privacy.notice}</p>
        ) : (
          <p>The privacy notice appears here.</p>
        )}
        {policyUrl && (
          <p>
            <a href={policyUrl} target="_blank" rel="noreferrer noopener">
              Privacy policy
            </a>
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          disabled={!canSend}
          {...(disabledReason && { 'aria-describedby': reasonId })}
        >
          {pending ? 'Sending…' : submitLabel}
        </Button>
        {disabledReason && (
          <p id={reasonId} className="text-sm text-muted-foreground">
            {disabledReason}
          </p>
        )}
      </div>
    </form>
  );
};
