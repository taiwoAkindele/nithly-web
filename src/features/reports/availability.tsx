// How much of a period a number covers, in words. A number that isn't known is never nought.
import type { Availability, VisitGaps } from '@/api/contracts/contracts';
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
      return from ? `Counted from ${day(from)}` : 'Not counted the whole time';
    case 'processing':
      return 'Still being updated';
    case 'unavailable':
      return from ? `Not counted before ${day(from)}` : 'Not counted';
  }
};

/** How many gaps are told one by one: the latest. */
const gapsTold = 3;

/** When visits weren't counted: the latest times, and how many more. Null without any. */
export const gapText = (gaps: VisitGaps = []) => {
  const told = gaps.slice(-gapsTold).map(({ from, to }) => periodText(from, to));
  const earlier = gaps.length - told.length;
  return told.length === 0
    ? null
    : `${told.join('; ')}${
        earlier > 0 ? `, and ${earlier} more ${earlier === 1 ? 'time' : 'times'} before` : ''
      }`;
};

/** When visits weren't counted or may not have been, and when counting them changed. Whole sentences, or nothing. */
export const visitNotes = ({
  gaps = [],
  possibleGaps = [],
  sharedVisitsFrom,
}: {
  gaps?: VisitGaps | undefined;
  possibleGaps?: VisitGaps | undefined;
  sharedVisitsFrom?: string | null | undefined;
}) => {
  const told = gapText(gaps);
  const possible = gapText(possibleGaps);
  return [
    ...(told
      ? [`Visits weren’t counted for all or part of ${told}. That isn’t the same as no visits.`]
      : []),
    ...(possible
      ? [
          `Some visits may be missing on ${possible}: too many messages came from a few addresses, which is usually a robot. These numbers don’t allow for it.`,
        ]
      : []),
    ...(sharedVisitsFrom
      ? [
          `Before ${day(sharedVisitsFrom)}, each browser tab counted as a visit of its own, so earlier numbers can’t be compared with later ones.`,
        ]
      : []),
  ].join(' ');
};

/** A count, or that there isn't one. */
export const Known = ({
  value,
  availability,
}: {
  value: number;
  availability: Availability | undefined;
}) => (isKnown(availability) ? value.toLocaleString() : notCounted);
