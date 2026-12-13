import * as React from 'react';
import { useReminderCommands } from '@/accounts/workspace-provider';
import { PlusIcon } from 'lucide-react';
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
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { useFocusFirstError } from '@/pages/auth/form-parts';
import { useConnectedRecords } from '@/records/connected-records';
import {
  calendarDate,
  displayDate,
  matchesQuery,
  recordKey,
  recordLabels,
  sameRecord,
  type RecordRef,
  type Reminder,
} from '@/records/model';
import { RecordIcon } from '@/records/record-summary';
import { addDays, addMonths, recordDate, timingOf } from './schedule';
import type { Cadence, ReminderTiming } from './types';

const selectClass = 'min-h-11 w-full rounded-md border border-input bg-surface px-3';
const repeatOptions = {
  weekly: { unit: 'weeks', count: 1 },
  monthly: { unit: 'months', count: 1 },
  quarterly: { unit: 'months', count: 3 },
  yearly: { unit: 'months', count: 12 },
} as const;
const repeatChoice = (repeat?: Cadence) =>
  !repeat
    ? 'once'
    : (Object.entries(repeatOptions).find(
        ([, option]) => option.unit === repeat.unit && option.count === repeat.count,
      )?.[0] ?? 'custom');

const RecordPicker = ({
  value,
  onChange,
  error,
}: {
  value?: RecordRef | undefined;
  onChange: (value: RecordRef) => void;
  error: string | undefined;
}) => {
  const [query, setQuery] = React.useState('');
  const { catalog } = useConnectedRecords();
  const selected = value && catalog.get(recordKey(value));
  const matches = [...catalog.values()].filter(({ searchText }) => matchesQuery(searchText, query));
  return (
    <div className="grid gap-2">
      <Field label="Find an associated record" error={error}>
        {(control) => (
          <Input
            {...control}
            type="search"
            value={query}
            autoComplete="off"
            onChange={(event) => setQuery(event.target.value)}
          />
        )}
      </Field>
      {selected && (
        <p className="wrap-anywhere text-sm text-muted-foreground">
          Selected · {selected.name} · {selected.vaultName}
        </p>
      )}
      {matches.length ? (
        <fieldset className="max-h-44 divide-y divide-divider overflow-y-auto rounded-md border border-input">
          <legend className="sr-only">Associated record</legend>
          {matches.slice(0, 30).map((record) => (
            <label
              key={recordKey(record.ref)}
              className="group flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-hover"
            >
              <input
                type="radio"
                name="associatedRecord"
                className="size-4 shrink-0 accent-primary"
                checked={Boolean(value && sameRecord(record.ref, value))}
                onChange={() => onChange(record.ref)}
              />
              <RecordIcon kind={record.presentation} />
              <span className="min-w-0 wrap-anywhere">
                <span className="block font-medium">{record.name}</span>
                <span className="block text-xs text-muted-foreground group-hover:text-foreground">
                  {recordLabels[record.presentation]} · {record.vaultName}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="text-sm text-muted-foreground">No matching records.</p>
      )}
      {matches.length > 30 && (
        <p className="text-xs text-muted-foreground">
          Showing 30 records. Search by name or tag to narrow the list.
        </p>
      )}
    </div>
  );
};

type EditorProps = {
  source?: RecordRef | undefined;
  reminder?: Reminder | undefined;
  follow?: boolean | undefined;
  onClose: () => void;
};

export const ReminderEditor = ({ source, reminder, follow, onClose }: EditorProps) => {
  const { saveSchedule } = useReminderCommands();
  const { getUnlockedSignal } = useSession();
  const { data } = useConnectedRecords();
  const notice = useToast();
  const timing = reminder ? timingOf(reminder) : undefined;
  const [selection, setSelection] = React.useState(source ?? reminder?.record);
  const [mode, setMode] = React.useState(
    follow || timing?.kind === 'relative' ? 'relative' : 'fixed',
  );
  const [repeat, setRepeat] = React.useState(
    repeatChoice(timing?.kind === 'fixed' ? timing.repeat : undefined),
  );
  const [lead, setLead] = React.useState(timing?.kind === 'relative' ? String(timing.lead) : '7');
  const [leadUnit, setLeadUnit] = React.useState<'days' | 'months'>(
    timing?.kind === 'relative' ? timing.unit : 'days',
  );
  const [repeatUnit, setRepeatUnit] = React.useState<'weeks' | 'months'>(
    timing?.kind === 'fixed' ? (timing.repeat?.unit ?? 'months') : 'months',
  );
  const [error, setError] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const formRef = React.useRef<HTMLFormElement>(null);
  useFocusFirstError(formRef, fieldErrors);
  const record = selection && data.records.find((entry) => sameRecord(entry, selection));
  const anchor = recordDate(record);
  const field = anchor?.field ?? (timing?.kind === 'relative' ? timing.field : undefined);
  const offset = Number(lead);
  const due =
    anchor &&
    lead.trim() &&
    Number.isInteger(offset) &&
    offset >= 0 &&
    offset <= (leadUnit === 'months' ? 12 : 365)
      ? leadUnit === 'months'
        ? addMonths(anchor.day, -offset)
        : addDays(anchor.day, -offset)
      : undefined;

  const save = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setFieldErrors({});
    if (!selection) {
      setError('Choose an associated record.');
      setFieldErrors({ source: 'Select a record from the results.' });
      return;
    }
    const invalid = event.currentTarget.querySelector<HTMLInputElement>('input:invalid');
    if (invalid) {
      const message =
        invalid.type === 'date'
          ? 'Choose a valid reminder date.'
          : 'Enter a number in the allowed range.';
      setError(message);
      setFieldErrors({ [invalid.name]: message });
      return;
    }
    const form = new FormData(event.currentTarget);
    let schedule: ReminderTiming = { kind: 'fixed' };
    if (mode === 'relative') {
      if (!field) {
        setError('Set the expiry or review date first.');
        return;
      }
      schedule = { kind: 'relative', field, unit: leadUnit, lead: lead.trim() ? offset : NaN };
    } else if (repeat === 'custom') {
      schedule = {
        kind: 'fixed',
        repeat: {
          unit: repeatUnit,
          count: Number(form.get('repeatCount')),
        },
      };
    } else if (Object.hasOwn(repeatOptions, repeat)) {
      schedule = { kind: 'fixed', repeat: repeatOptions[repeat as keyof typeof repeatOptions] };
    }
    const failure = saveSchedule(
      getUnlockedSignal(),
      {
        source: selection,
        timing: schedule,
        dueOn: String(form.get('dueOn') ?? ''),
        note: String(form.get('note') ?? ''),
      },
      reminder,
    );
    if (failure) {
      setError(failure);
      return;
    }
    notice({ title: reminder ? 'Schedule updated' : 'Reminder saved', variant: 'success' });
    onClose();
  };

  return (
    <form
      ref={formRef}
      className="grid gap-4"
      noValidate
      onSubmit={save}
      onChange={() => {
        if (error) setError('');
        if (Object.keys(fieldErrors).length) setFieldErrors({});
      }}
    >
      {error && <Alert title={error} variant="danger" />}
      {!source && !reminder && (
        <RecordPicker
          value={selection}
          error={fieldErrors['source']}
          onChange={(ref) => {
            setSelection(ref);
            setMode('fixed');
            setError('');
            setFieldErrors({});
          }}
        />
      )}
      {field && (
        <Field label="Schedule type">
          {(control) => (
            <select
              {...control}
              className={selectClass}
              value={mode}
              onChange={(event) => setMode(event.target.value)}
            >
              <option value="fixed">Fixed date</option>
              <option value="relative">Follow the {field} date</option>
            </select>
          )}
        </Field>
      )}
      {mode === 'relative' && field ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Lead time" error={fieldErrors['lead']}>
              {(control) => (
                <Input
                  {...control}
                  type="number"
                  name="lead"
                  required
                  min={0}
                  max={leadUnit === 'months' ? 12 : 365}
                  value={lead}
                  onChange={(event) => setLead(event.target.value)}
                />
              )}
            </Field>
            <Field label="Lead time unit">
              {(control) => (
                <select
                  {...control}
                  className={selectClass}
                  value={leadUnit}
                  onChange={(event) =>
                    setLeadUnit(event.target.value === 'months' ? 'months' : 'days')
                  }
                >
                  <option value="days">Days before</option>
                  <option value="months">Months before</option>
                </select>
              )}
            </Field>
          </div>
          <p className="text-sm text-muted-foreground">
            {due
              ? `Reminder date · ${displayDate(due)}. This follows future changes to the ${field} date.`
              : !anchor
                ? `Paused until the ${field} date is restored.`
                : 'Choose a lead time within the supported range.'}
          </p>
        </>
      ) : (
        <>
          <Field label="Reminder date" error={fieldErrors['dueOn']}>
            {(control) => (
              <Input
                {...control}
                type="date"
                name="dueOn"
                defaultValue={reminder?.dueOn ?? calendarDate(new Date())}
                required
              />
            )}
          </Field>
          <Field label="Repeat">
            {(control) => (
              <select
                {...control}
                className={selectClass}
                value={repeat}
                onChange={(event) => setRepeat(event.target.value)}
              >
                <option value="once">Does not repeat</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
                <option value="custom">Custom interval</option>
              </select>
            )}
          </Field>
          {repeat === 'custom' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Repeat every" error={fieldErrors['repeatCount']}>
                {(control) => (
                  <Input
                    {...control}
                    type="number"
                    min={1}
                    max={repeatUnit === 'weeks' ? 52 : 24}
                    required
                    name="repeatCount"
                    defaultValue={timing?.kind === 'fixed' ? (timing.repeat?.count ?? 1) : 1}
                  />
                )}
              </Field>
              <Field label="Repeat unit">
                {(control) => (
                  <select
                    {...control}
                    value={repeatUnit}
                    onChange={(event) =>
                      setRepeatUnit(event.target.value === 'weeks' ? 'weeks' : 'months')
                    }
                    className={selectClass}
                  >
                    <option value="weeks">Weeks</option>
                    <option value="months">Months</option>
                  </select>
                )}
              </Field>
            </div>
          )}
        </>
      )}
      <Field label="Note (optional)">
        {(control) => (
          <Input {...control} name="note" autoComplete="off" defaultValue={reminder?.note} />
        )}
      </Field>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">{reminder ? 'Save schedule' : 'Save reminder'}</Button>
      </DialogFooter>
    </form>
  );
};

export const ReminderDialog = ({
  source,
  follow,
  trigger,
  reminder,
}: Omit<EditorProps, 'onClose'> & { trigger?: React.ReactElement }) => {
  const [open, setOpen] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="secondary">
            <PlusIcon aria-hidden /> Add reminder
          </Button>
        )}
      </DialogTrigger>
      <DialogContent data-cover-toasts="">
        <DialogHeader>
          <DialogTitle>{reminder ? 'Edit schedule' : 'Add reminder'}</DialogTitle>
          <DialogDescription>
            {reminder
              ? 'Apply changes to this schedule. Past actions stay in its history.'
              : 'Choose when you want to be reminded about a record.'}
          </DialogDescription>
        </DialogHeader>
        {open && (
          <ReminderEditor
            source={source}
            follow={follow}
            reminder={reminder}
            onClose={() => setOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};
