import { useId, useState } from 'react';
import { CircleAlertIcon, Ellipsis } from 'lucide-react';
import { useFetcher } from 'react-router';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import type { ResponseAnswer, ResponseDetail } from '@/api/contracts/contracts';
import type { ResponsesResult } from './form-responses';
import { RequestError } from '@/app/layout';
import { useFeedback } from '@/hooks/use-feedback';

const submitJson = { method: 'post', encType: 'application/json' } as const;

/** The control for one question, as the person was asked it. */
const AnswerControl = ({
  answer,
  value,
  onChange,
  control,
  disabled,
}: {
  answer: ResponseAnswer;
  value: string[];
  onChange: (value: string[]) => void;
  control: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true };
  disabled: boolean;
}) => {
  const [first = ''] = value;
  if (answer.type === 'single_choice' && answer.options) {
    return (
      <Select value={first} onValueChange={(next) => onChange([next])} disabled={disabled}>
        <SelectTrigger
          {...control}
          className="h-(--control-min-height) w-full border-input text-base"
        >
          <SelectValue placeholder="Choose an option" />
        </SelectTrigger>
        <SelectContent>
          {answer.options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  if (answer.type === 'long_text') {
    return (
      <Textarea
        {...control}
        value={first}
        rows={5}
        readOnly={disabled}
        onChange={(event) => onChange([event.target.value])}
      />
    );
  }
  return (
    <Input
      {...control}
      value={first}
      readOnly={disabled}
      inputMode={answer.type === 'number' ? 'decimal' : undefined}
      type={answer.type === 'email' ? 'email' : 'text'}
      onChange={(event) => onChange([event.target.value])}
    />
  );
};

/** A multiple-choice answer: a group of checkboxes, named by its question, as on the form. */
const ChoiceGroup = ({
  answer,
  options,
  value,
  onChange,
  error,
  disabled,
}: {
  answer: ResponseAnswer;
  options: NonNullable<ResponseAnswer['options']>;
  value: string[];
  onChange: (value: string[]) => void;
  error: string | undefined;
  disabled: boolean;
}) => {
  const groupId = useId();
  return (
    <fieldset
      className="flex flex-col gap-2"
      aria-describedby={error ? `${groupId}-error` : undefined}
    >
      <legend className="mb-2 text-sm font-semibold">{answer.label}</legend>
      {options.map((option) => (
        <div key={option.id} className="flex items-center gap-3">
          <Checkbox
            id={`${groupId}-${option.id}`}
            checked={value.includes(option.id)}
            disabled={disabled}
            {...(error && { 'aria-invalid': true })}
            onCheckedChange={(checked) =>
              onChange(
                checked === true
                  ? [...value, option.id]
                  : value.filter((item) => item !== option.id),
              )
            }
          />
          <Label htmlFor={`${groupId}-${option.id}`} className="font-normal">
            {option.label}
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
};

/** Corrects one answer. The server checks it against the question as it was asked. */
export const CorrectAnswerDialog = ({
  answer,
  submissionId,
  onClose,
}: {
  answer: ResponseAnswer;
  submissionId: string;
  onClose: () => void;
}) => {
  const correcting = useFetcher<ResponsesResult>();
  const pending = correcting.state !== 'idle';
  const [value, setValue] = useState(answer.raw);
  useFeedback(correcting, { onDone: onClose, inlineErrors: true });
  const result = correcting.state === 'idle' ? correcting.data : undefined;
  const multiple = answer.type === 'multiple_choice';
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Correct an answer</DialogTitle>
          <DialogDescription>
            Use this when the person asks you to fix what they told you. The response keeps its
            version; the correction is recorded with your name, without the old answer.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void correcting.submit(
              {
                intent: 'correct',
                submissionId,
                fieldId: answer.fieldId,
                value: multiple ? value : (value[0] ?? ''),
              },
              submitJson,
            );
          }}
        >
          {result?.error && <RequestError {...result.error} />}
          {multiple && answer.options ? (
            <ChoiceGroup
              answer={answer}
              options={answer.options}
              value={value}
              onChange={setValue}
              error={result?.fields?.['value']}
              disabled={pending}
            />
          ) : (
            <Field label={answer.label} error={result?.fields?.['value']}>
              {(control) => (
                <AnswerControl
                  answer={answer}
                  value={value}
                  onChange={setValue}
                  control={control}
                  disabled={pending}
                />
              )}
            </Field>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? 'Saving…' : 'Save correction'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

/** One confirmation for the response. Remounted each time it opens, so an old error never shows. */
/**
 * The delete request's key. The responses list watches it too: deleting the open response unmounts
 * this dialog, and the list, which stays, confirms the deletion and closes the panel.
 */
export const deleteResponseKey = 'delete-response';

const ConfirmResponseChange = ({
  intent,
  submissionId,
  onClose,
  onDone,
}: {
  intent: 'withdraw' | 'delete';
  submissionId: string;
  onClose: () => void;
  onDone: () => void;
}) => {
  const withdraw = intent === 'withdraw';
  const changing = useFetcher<ResponsesResult>(withdraw ? {} : { key: deleteResponseKey });
  const pending = changing.state !== 'idle';
  // A kept delete request may hold an earlier attempt's answer: show only this dialog's own.
  const [sent, setSent] = useState(false);
  useFeedback(withdraw ? changing : { state: 'idle' }, { inlineErrors: true, onDone });
  const label = withdraw ? 'Withdraw consent' : 'Delete response';
  const busyLabel = withdraw ? 'Withdrawing…' : 'Deleting…';
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {withdraw ? 'Withdraw marketing consent?' : 'Delete this response?'}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {withdraw
              ? 'The consent given with this response is marked withdrawn, with your name and the time. The response itself is kept.'
              : 'Its answers, consent record and history are erased and can’t be brought back. Its conversion stays counted, with nothing personal behind it. Copies already exported or emailed aren’t affected.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {sent && !pending && changing.data?.error && <RequestError {...changing.data.error} />}
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <Button
            variant={withdraw ? 'primary' : 'destructive'}
            disabled={pending}
            onClick={() => {
              setSent(true);
              void changing.submit({ intent, submissionId }, submitJson);
            }}
          >
            {pending ? busyLabel : label}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

/**
 * The response's personal data actions: restrict processing or lift it, withdraw marketing
 * consent, and delete it for good.
 */
export const ResponseActions = ({
  detail,
  canManage,
  canDelete,
}: {
  detail: ResponseDetail;
  canManage: boolean;
  canDelete: boolean;
}) => {
  const changing = useFetcher<ResponsesResult>();
  const [confirming, setConfirming] = useState<'withdraw' | 'delete' | null>(null);
  useFeedback(changing);
  const consentGiven = detail.consent?.status === 'given';
  if (!canManage && !canDelete) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            variant="ghost"
            className="size-9 px-0"
            aria-label="More actions for this response"
            disabled={changing.state !== 'idle'}
          >
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canManage && (
            <DropdownMenuItem
              onSelect={() =>
                void changing.submit(
                  { intent: 'restrict', submissionId: detail.id, restricted: !detail.restricted },
                  submitJson,
                )
              }
            >
              {detail.restricted ? 'Lift restriction' : 'Restrict processing'}
            </DropdownMenuItem>
          )}
          {canManage && consentGiven && (
            <DropdownMenuItem onSelect={() => setConfirming('withdraw')}>
              Withdraw marketing consent
            </DropdownMenuItem>
          )}
          {canDelete && (
            <DropdownMenuItem onSelect={() => setConfirming('delete')}>
              Delete response
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {confirming && (
        <ConfirmResponseChange
          key={confirming}
          intent={confirming}
          submissionId={detail.id}
          onClose={() => setConfirming(null)}
          onDone={() => setConfirming(null)}
        />
      )}
    </>
  );
};
