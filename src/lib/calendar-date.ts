const shape = /^(\d{4})-(\d{2})-(\d{2})$/;

const isLeapYear = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const daysInMonth = (year: number, month: number) =>
  month === 2 ? (isLeapYear(year) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;

/**
 * True for a real Gregorian calendar date written exactly as `YYYY-MM-DD`.
 * Pure string arithmetic: no `Date`, so the answer never depends on the time
 * zone and nothing is normalised (2025-02-29 is rejected, not rolled over).
 */
export const isCalendarDate = (value: string) => {
  const match = shape.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number) as [number, number, number, number];
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
};
