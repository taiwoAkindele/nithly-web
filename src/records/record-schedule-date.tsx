import * as React from 'react';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { relativeCount } from '@/reminders/maintenance';
import type { RecordDateField } from '@/reminders/types';
import { useConnectedRecords } from './connected-records';
import type { RecordRef } from './model';

export const RecordScheduleDate = ({
  source,
  field,
  initial = '',
}: {
  source?: RecordRef | undefined;
  field: RecordDateField;
  initial?: string | undefined;
}) => {
  const { data } = useConnectedRecords();
  const [day, setDay] = React.useState(initial);
  const affected = source && day !== initial ? relativeCount(data.reminders, source, field) : 0;
  const label = field === 'expiry' ? 'Expiry date (optional)' : 'Review date (optional)';
  const hint = affected
    ? `${affected} date-linked ${affected === 1 ? 'schedule' : 'schedules'} will ${day ? 'follow the new date' : 'pause until a date is restored'}. Fixed-date reminders keep their dates.`
    : 'This date appears on Home. You can set a reminder separately.';
  return (
    <Field label={label} hint={hint}>
      {(control) => (
        <Input
          {...control}
          type="date"
          name={field === 'expiry' ? 'expiry' : 'reviewOn'}
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
      )}
    </Field>
  );
};
