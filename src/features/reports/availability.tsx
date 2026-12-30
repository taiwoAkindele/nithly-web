// How much of a period a number covers, in words. A number that isn't known is never nought.
import type { Availability } from '@/api/contracts/contracts';
import { periodText } from './report-period';

/** Something that isn't counted: never shown as nought. */
export const notCounted = (
  <span className="text-muted-foreground">
    <span aria-hidden>—</span>
    <span className="sr-only">Not counted</span>
  </span>
);

const day = (date: string) => periodText(date, date);

/** Whether there is a number at all. A server a release behind doesn't say: then there is. */
export const isKnown = (availability: Availability | undefined) =>
  availability?.state !== 'unavailable';

/** Whether a day or month that starts here is before anything was recorded. */
export const isBefore = (start: string, { state, from }: Availability = whole) =>
  state === 'unavailable' || (state !== 'complete' && from !== null && start < from);
const whole: Availability = { state: 'complete', from: null };

/** What the number covers when that isn't everything asked for, or nothing. */
export const coverageText = ({ state, from }: Availability = whole) => {
  switch (state) {
    case 'complete':
      return null;
    case 'partial':
      return from && `Counted from ${day(from)}`;
    case 'processing':
      return 'Still being updated';
    case 'unavailable':
      return from ? `Not counted before ${day(from)}` : 'Not counted';
  }
};

/** A count, or that there isn't one. */
export const Known = ({
  value,
  availability,
}: {
  value: number;
  availability: Availability | undefined;
}) => (isKnown(availability) ? value.toLocaleString() : notCounted);
