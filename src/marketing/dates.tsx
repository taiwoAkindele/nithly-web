const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

/** A moment as people read it, with the time, inside a machine-readable <time>. */
export const formatDateTime = (value: string) => (
  <time dateTime={value}>{dateTimeFormat.format(new Date(value))}</time>
);

/** The same moment as plain text, for labels that can't hold markup. */
export const dateTimeText = (value: string) => dateTimeFormat.format(new Date(value));
