import * as React from 'react';
import { BellIcon, CheckIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { useConnectedRecords } from './connected-records';
import { displayDate, isCalendarDate, sameRecord, type RecordRef, type Reminder } from './model';
import { recordErrorMessages, recordService } from './record-service';

const ReminderDialog = ({ source, reminder }: { source: RecordRef; reminder?: Reminder }) => {
  const [open, setOpen] = React.useState(false);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const changeOpen = (value: boolean) => {
    setOpen(value);
    setError('');
  };

  const submit = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const dueOn = String(form.get('dueOn') ?? '');
    if (!isCalendarDate(dueOn)) {
      setError('Choose a reminder date.');
      return;
    }
    setBusy(true);
    const result = await recordService.saveReminder(
      source,
      dueOn,
      String(form.get('note') ?? ''),
      reminder?.id,
    );
    setBusy(false);
    if (result.ok) changeOpen(false);
    else setError(recordErrorMessages[result.error]);
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        {reminder ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Edit reminder for ${displayDate(reminder.dueOn)}`}
          >
            <PencilIcon aria-hidden />
          </Button>
        ) : (
          <Button variant="secondary">
            <PlusIcon aria-hidden /> Add reminder
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{reminder ? 'Edit reminder' : 'Add reminder'}</DialogTitle>
          <DialogDescription>
            This reminder appears on Home on the date you choose.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <form onSubmit={submit} noValidate className="flex flex-col gap-4">
            <Field label="Reminder date" error={error}>
              {(control) => (
                <Input
                  {...control}
                  type="date"
                  name="dueOn"
                  defaultValue={reminder?.dueOn}
                  required
                />
              )}
            </Field>
            <Field label="Note (optional)">
              {(control) => (
                <Input {...control} name="note" autoComplete="off" defaultValue={reminder?.note} />
              )}
            </Field>
            <DialogFooter>
              <Button variant="secondary" disabled={busy} onClick={() => changeOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Saving…' : 'Save reminder'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
};

export const RecordReminders = ({ source }: { source: RecordRef }) => {
  const { data } = useConnectedRecords();
  const notify = useToast();
  const labelId = React.useId();
  const reminders = data.reminders
    .filter(({ record }) => sameRecord(record, source))
    .sort((left, right) => left.dueOn.localeCompare(right.dueOn));
  const active = reminders.filter(({ completed }) => !completed);
  const completed = reminders.filter((reminder) => reminder.completed);

  const changeReminder = async (id: string, action: 'complete' | 'delete') => {
    const result = await (action === 'complete'
      ? recordService.completeReminder(id)
      : recordService.deleteReminder(id));
    if (!result.ok)
      notify({
        title: 'Reminder couldn’t be updated',
        description: recordErrorMessages[result.error],
        variant: 'danger',
      });
  };

  return (
    <section aria-labelledby={labelId} className="rounded-md border border-divider bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <BellIcon className="size-5 text-link" aria-hidden />
          <h2 id={labelId} className="font-semibold">
            Reminders
          </h2>
        </div>
        <ReminderDialog source={source} />
      </div>
      {active.length ? (
        <ul className="divide-y divide-divider border-t border-divider">
          {active.map((reminder) => (
            <li
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-5"
              key={reminder.id}
            >
              <div className="min-w-0">
                <time className="font-medium" dateTime={reminder.dueOn}>
                  {displayDate(reminder.dueOn)}
                </time>
                {reminder.note && (
                  <p className="break-words text-sm text-muted-foreground">{reminder.note}</p>
                )}
              </div>
              <div className="flex items-center">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Complete reminder for ${displayDate(reminder.dueOn)}`}
                  onClick={() => {
                    void changeReminder(reminder.id, 'complete');
                  }}
                >
                  <CheckIcon aria-hidden />
                </Button>
                <ReminderDialog source={source} reminder={reminder} />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove reminder for ${displayDate(reminder.dueOn)}`}
                  onClick={() => {
                    void changeReminder(reminder.id, 'delete');
                  }}
                >
                  <Trash2Icon aria-hidden />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 pb-4 text-sm text-muted-foreground sm:px-5">No active reminders.</p>
      )}
      {completed.length > 0 && (
        <details className="border-t border-divider px-4 py-2 sm:px-5">
          <summary className="min-h-10 cursor-pointer py-2 text-sm">Completed reminders</summary>
          <ul className="space-y-1 pb-2">
            {completed.map(({ id, dueOn, note }) => (
              <li key={id} className="break-words text-sm text-muted-foreground">
                <time dateTime={dueOn}>{displayDate(dueOn)}</time>
                {note && ` · ${note}`}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
};
