export type RecordDateField = 'expiry' | 'review';
export type Cadence = { unit: 'weeks' | 'months'; count: number };
export type ReminderTiming =
  | { kind: 'fixed'; repeat?: Cadence }
  | { kind: 'relative'; field: RecordDateField; unit: 'days' | 'months'; lead: number };

export type OccurrenceChange = {
  key: string;
  dueOn?: string;
  wakeOn?: string;
};

export type OccurrenceHistory = {
  key: string;
  dueOn: string;
  actedOn: string;
  outcome: 'completed' | 'dismissed' | 'deleted';
  note?: string;
  skipped?: number;
};
