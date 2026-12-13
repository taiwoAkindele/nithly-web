import * as React from 'react';
import { useReminderCommands } from '@/accounts/workspace-provider';
import { useRecordService } from '@/accounts/workspace-provider';
import { CheckIcon, ClockIcon, EllipsisIcon } from 'lucide-react';
import { Link } from 'react-router';
import { useSession } from '@/auth/session';
import { Alert } from '@/components/ui/alert';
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { displayDate, recordPath, type RecordRef, type Reminder } from '@/records/model';
import { ReminderDialog, ReminderEditor } from './ReminderEditor';
import { addDays, hasSeries, scheduleLabel, type Occurrence } from './schedule';
import type { OccurrenceHistory } from './types';

export const LinkedRecord = ({
  source,
  ...props
}: Omit<React.ComponentProps<typeof Link>, 'to' | 'onClick'> & { source: RecordRef }) => {
  const recordService = useRecordService();
  const { getUnlockedSignal } = useSession();
  const notify = useToast();
  return (
    <Link
      {...props}
      to={recordPath(source)}
      onClick={(event) => {
        if (getUnlockedSignal()?.aborted === false && recordService.hasRecord(source)) return;
        event.preventDefault();
        notify({ title: 'This record is no longer available', variant: 'danger' });
      }}
    />
  );
};

type Action = 'snooze' | 'reschedule' | 'edit' | 'delete' | 'series';
const actionTitles = {
  snooze: 'Snooze reminder',
  reschedule: 'Reschedule this occurrence',
  edit: 'Edit schedule',
  delete: 'Delete this occurrence?',
  series: 'Delete reminder schedule?',
};

export const ReminderActions = ({
  occurrence,
  today,
}: {
  occurrence: Occurrence;
  today: string;
}) => {
  const { actOnOccurrence, deleteSchedule } = useReminderCommands();
  const { getUnlockedSignal } = useSession();
  const notify = useToast();
  const [task, setTask] = React.useState<{ action: Action; target: Occurrence }>();
  const [error, setError] = React.useState('');
  const { reminder, dueOn } = occurrence;
  const series = hasSeries(reminder);
  const actions = React.useRef<HTMLDivElement>(null);
  const moreButton = React.useRef<HTMLButtonElement>(null);
  const returnFocus = React.useRef<HTMLButtonElement | null>(null);
  const openingDialog = React.useRef(false);
  const choose = (action: Action, trigger: HTMLButtonElement | null) => {
    returnFocus.current = trigger;
    setError('');
    setTask({ action, target: occurrence });
  };
  const chooseFromMenu = (action: Action) => {
    openingDialog.current = true;
    choose(action, moreButton.current);
  };
  const focusAfterChange = () => {
    const group = actions.current?.closest('section')?.querySelector<HTMLHeadingElement>('h2');
    const page = actions.current?.closest('main')?.querySelector<HTMLHeadingElement>('h1');
    requestAnimationFrame(() => {
      if (group?.isConnected) group.focus({ preventScroll: true });
      else if (page?.isConnected) page.focus();
    });
  };
  const finish = (kind: 'complete' | 'dismiss') => {
    const failure = actOnOccurrence(getUnlockedSignal(), occurrence, { kind });
    if (!failure) focusAfterChange();
    notify(
      failure
        ? { title: failure, variant: 'danger' }
        : {
            title: kind === 'complete' ? 'Occurrence completed' : 'Occurrence dismissed',
            ...(kind === 'complete'
              ? { description: 'You can update expiry and review dates on the record.' }
              : {}),
            variant: 'success',
          },
    );
  };
  const save = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!task || task.action === 'edit') return;
    const signal = getUnlockedSignal();
    const day = String(new FormData(event.currentTarget).get('day') ?? '');
    const failure =
      task.action === 'series'
        ? deleteSchedule(signal, task.target.reminder)
        : actOnOccurrence(
            signal,
            task.target,
            task.action === 'delete' ? { kind: 'delete' } : { kind: task.action, day },
          );
    if (failure) {
      setError(failure);
      return;
    }
    focusAfterChange();
    notify({
      title:
        task.action === 'snooze'
          ? 'Reminder snoozed'
          : task.action === 'reschedule'
            ? 'Occurrence rescheduled'
            : 'Reminder removed',
      variant: 'success',
    });
    setTask(undefined);
  };

  return (
    <div
      ref={actions}
      role="group"
      aria-label={reminder.note || `${scheduleLabel(reminder)} reminder for ${displayDate(dueOn)}`}
      className="flex w-full flex-wrap items-center gap-1 sm:w-auto"
    >
      <Button
        variant="ghost"
        className="gap-1.5 px-2"
        aria-label={`Complete reminder for ${displayDate(dueOn)}`}
        onClick={() => finish('complete')}
      >
        <CheckIcon className="hidden min-[360px]:block" aria-hidden /> Complete
      </Button>
      <Button
        variant="ghost"
        className="gap-1.5 px-2"
        aria-label={`Snooze reminder for ${displayDate(dueOn)}`}
        onClick={(event) => choose('snooze', event.currentTarget)}
      >
        <ClockIcon className="hidden min-[360px]:block" aria-hidden /> Snooze
      </Button>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={moreButton}
            variant="ghost"
            size="icon"
            className="ml-auto sm:ml-0"
            aria-label={`Reminder actions for ${displayDate(dueOn)}`}
          >
            <EllipsisIcon aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          onCloseAutoFocus={(event) => {
            if (openingDialog.current) event.preventDefault();
            openingDialog.current = false;
          }}
        >
          <DropdownMenuItem onSelect={() => chooseFromMenu('reschedule')}>
            Reschedule this occurrence
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => finish('dismiss')}>
            Dismiss this occurrence
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => chooseFromMenu('edit')}>Edit schedule</DropdownMenuItem>
          {series && (
            <DropdownMenuItem onSelect={() => chooseFromMenu('delete')}>
              Delete this occurrence
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => chooseFromMenu('series')}>
            {series ? 'Delete schedule' : 'Delete reminder'}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog
        open={Boolean(task)}
        onOpenChange={(open) => {
          if (!open) setTask(undefined);
        }}
      >
        {task && (
          <DialogContent
            data-cover-toasts=""
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (returnFocus.current?.isConnected) returnFocus.current.focus();
            }}
          >
            <DialogHeader>
              <DialogTitle>{actionTitles[task.action]}</DialogTitle>
              <DialogDescription>
                {task.action === 'snooze'
                  ? 'Choose when this reminder should return. Its original due date stays visible.'
                  : task.action === 'reschedule'
                    ? 'Choose a new date for this occurrence. The repeat pattern stays the same.'
                    : task.action === 'edit'
                      ? 'Update future occurrences and keep past actions in history.'
                      : task.action === 'delete'
                        ? 'This removes the occurrence and keeps the schedule.'
                        : 'This removes the schedule and its occurrence history.'}
              </DialogDescription>
            </DialogHeader>
            {task.action === 'edit' ? (
              <ReminderEditor reminder={task.target.reminder} onClose={() => setTask(undefined)} />
            ) : (
              <form className="grid gap-4" noValidate onSubmit={save}>
                {error && <Alert title={error} variant="danger" />}
                {(task.action === 'snooze' || task.action === 'reschedule') && (
                  <Field
                    label={task.action === 'snooze' ? 'Snooze until' : 'New occurrence date'}
                    error={error.startsWith('Choose a ') ? error : undefined}
                  >
                    {(control) => (
                      <Input
                        {...control}
                        type="date"
                        name="day"
                        onChange={() => setError('')}
                        required
                        defaultValue={
                          task.action === 'snooze'
                            ? addDays(task.target.wakeOn > today ? task.target.wakeOn : today, 1)
                            : task.target.dueOn
                        }
                      />
                    )}
                  </Field>
                )}
                <DialogFooter>
                  <Button variant="secondary" onClick={() => setTask(undefined)}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant={
                      task.action === 'delete' || task.action === 'series'
                        ? 'destructive'
                        : 'primary'
                    }
                  >
                    {task.action === 'snooze'
                      ? 'Snooze reminder'
                      : task.action === 'reschedule'
                        ? 'Save occurrence date'
                        : task.action === 'delete'
                          ? 'Delete occurrence'
                          : series
                            ? 'Delete schedule'
                            : 'Delete reminder'}
                  </Button>
                </DialogFooter>
              </form>
            )}
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
};

export const OccurrenceDetails = ({
  occurrence,
  today,
}: {
  occurrence: Occurrence;
  today: string;
}) => (
  <div className="min-w-0">
    {occurrence.reminder.note && (
      <p className="wrap-anywhere font-medium">{occurrence.reminder.note}</p>
    )}
    <p className="text-sm text-muted-foreground">
      {occurrence.wakeOn > today && occurrence.snoozedUntil
        ? 'Snoozed · '
        : occurrence.wakeOn < today
          ? 'Overdue · '
          : occurrence.wakeOn === today
            ? 'Due today · '
            : 'Scheduled · '}
      <time dateTime={occurrence.dueOn}>{displayDate(occurrence.dueOn)}</time> ·{' '}
      {scheduleLabel(occurrence.reminder)}
    </p>
    {occurrence.snoozedUntil && (
      <p className="text-sm text-muted-foreground">
        {occurrence.wakeOn > today ? 'Returns' : 'Resurfaced'}{' '}
        {displayDate(occurrence.snoozedUntil)}
      </p>
    )}
  </div>
);

export const HistoryDetails = ({
  entry,
  reminder,
}: {
  entry: OccurrenceHistory;
  reminder: Reminder;
}) => (
  <div className="min-w-0 text-sm text-muted-foreground">
    <p className="wrap-anywhere">
      {entry.outcome === 'completed' ? 'Completed' : 'Dismissed'} ·{' '}
      <time dateTime={entry.dueOn}>{displayDate(entry.dueOn)}</time>
      {(entry.note ?? reminder.note) && ` · ${entry.note ?? reminder.note}`}
    </p>
    {entry.skipped ? (
      <p>
        {entry.skipped} missed {entry.skipped === 1 ? 'repeat' : 'repeats'} skipped.
      </p>
    ) : null}
  </div>
);

export const PausedActions = ({ reminder }: { reminder: Reminder }) => {
  const { deleteSchedule } = useReminderCommands();
  const { getUnlockedSignal } = useSession();
  const notify = useToast();
  const [confirm, setConfirm] = React.useState(false);
  const [error, setError] = React.useState('');
  return (
    <div className="flex flex-wrap gap-2">
      <ReminderDialog
        reminder={reminder}
        trigger={<Button variant="secondary">Edit schedule</Button>}
      />
      <Dialog
        open={confirm}
        onOpenChange={(open) => {
          setError('');
          setConfirm(open);
        }}
      >
        <DialogTrigger asChild>
          <Button variant="ghost">Delete schedule</Button>
        </DialogTrigger>
        <DialogContent data-cover-toasts="">
          <DialogHeader>
            <DialogTitle>Delete paused schedule?</DialogTitle>
            <DialogDescription>
              This removes the paused reminder and its occurrence history.
            </DialogDescription>
          </DialogHeader>
          {error && <Alert title={error} variant="danger" />}
          <DialogFooter>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const failure = deleteSchedule(getUnlockedSignal(), reminder);
                if (failure) setError(failure);
                else {
                  setConfirm(false);
                  notify({ title: 'Schedule removed', variant: 'success' });
                }
              }}
            >
              Delete schedule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
