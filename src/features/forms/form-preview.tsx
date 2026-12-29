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
import { Alert } from '@/components/ui/alert';
import {
  answerMessage,
  checkAnswers,
  type FormDefinition,
  type FormDraftInput,
} from '@/api/contracts/contracts';

type DraftField = FormDraftInput['fields'][number];
type PreviewAnswers = Record<string, string | string[]>;

const textValue = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : '';

const PreviewField = ({
  field,
  value,
  error,
  onChange,
}: {
  field: DraftField;
  value: string | string[] | undefined;
  error: string | undefined;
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
                onChange={(event) => onChange(event.target.value)}
              />
            );
          case 'single_choice':
            return (
              <Select value={textValue(value)} onValueChange={onChange}>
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
 * a draft never becomes public to be previewed. Submitting checks the answers by the server's own
 * rules, in the browser, and shows what people would see next. Nothing is sent or kept.
 */
export const FormPreview = ({
  draft,
  policyUrl,
  headingLevel = 'h2',
}: {
  draft: FormDraftInput;
  /** The privacy policy the form links to, if any is known. */
  policyUrl: string | null;
  /** h3 where the preview sits inside a titled section. */
  headingLevel?: 'h2' | 'h3';
}) => {
  const [answers, setAnswers] = useState<PreviewAnswers>({});
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const consentId = useId();
  const marketing = draft.privacy.marketingConsent;
  const Heading = headingLevel;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Only this draft's questions: one removed since it was answered isn't part of the form.
    const given = Object.fromEntries(
      draft.fields.flatMap(({ id }) => (answers[id] === undefined ? [] : [[id, answers[id]]])),
    );
    const checked = checkAnswers(draft as FormDefinition, given);
    const problems = 'errors' in checked ? checked.errors : {};
    setErrors(
      Object.fromEntries(
        draft.fields.flatMap((field) => {
          const code = problems[field.id];
          return code ? [[field.id, answerMessage(field, code)]] : [];
        }),
      ),
    );
    setSubmitted(checked.ok);
  };
  const startAgain = () => {
    setAnswers({});
    setConsent(false);
    setSubmitted(false);
  };

  if (submitted) {
    return (
      <div className="space-y-4">
        <div role="status" className="space-y-2">
          <Heading className="text-lg font-semibold whitespace-pre-line wrap-anywhere">
            {draft.successMessage}
          </Heading>
        </div>
        <Alert variant="info" title="This was a preview">
          Nothing was sent or saved.
        </Alert>
        <Button size="sm" variant="secondary" onClick={startAgain}>
          Fill it in again
        </Button>
      </div>
    );
  }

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
          onChange={(value) => setAnswers((current) => ({ ...current, [field.id]: value }))}
        />
      ))}
      {marketing && (
        <div className="flex items-start gap-3">
          <Checkbox
            id={consentId}
            checked={consent}
            className="mt-0.5"
            onCheckedChange={(checked) => setConsent(checked === true)}
          />
          <Label htmlFor={consentId} className="font-normal leading-snug">
            {marketing.wording || <span className="text-muted-foreground">Consent wording</span>}
          </Label>
        </div>
      )}
      <Button type="submit">Submit</Button>
      {/* One small line under the button, as on the hosted page, when there's a policy to link. */}
      {policyUrl && (
        <p className="-mt-3 text-sm text-muted-foreground">
          <a href={policyUrl} target="_blank" rel="noreferrer noopener">
            Privacy policy
          </a>
        </p>
      )}
    </form>
  );
};
