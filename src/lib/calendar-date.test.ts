import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { isCalendarDate } from './calendar-date';

const pad = (value: number, length: number) => String(value).padStart(length, '0');

describe('isCalendarDate', () => {
  it('accepts real dates, month ends and leap days', () => {
    for (const value of [
      '2026-01-01',
      '2026-01-31',
      '2026-04-30',
      '2026-12-31',
      '2024-02-29',
      '2000-02-29',
      '1600-02-29',
      '0000-02-29',
      '9999-12-31',
    ])
      expect(isCalendarDate(value), value).toBe(true);
  });

  it('rejects impossible months, days and February dates', () => {
    for (const value of [
      '2026-00-10',
      '2026-13-01',
      '2026-01-00',
      '2026-01-32',
      '2026-04-31',
      '2026-06-31',
      '2026-09-31',
      '2026-11-31',
      '2026-02-29',
      '2025-02-29',
      '1900-02-29',
      '2100-02-29',
      '2024-02-30',
    ])
      expect(isCalendarDate(value), value).toBe(false);
  });

  it('rejects anything that is not exactly YYYY-MM-DD', () => {
    for (const value of [
      '',
      '2026-1-01',
      '2026-01-1',
      '26-01-01',
      '+02026-01-01',
      '2026/01/01',
      '2026-01-01T00:00:00Z',
      ' 2026-01-01',
      '2026-01-01 ',
      '2026-01-01\n',
      '２０２６-01-01',
      '2026-0a-01',
      'Thu Jan 01 2026',
    ])
      expect(isCalendarDate(value), JSON.stringify(value)).toBe(false);
  });

  it('agrees with the previous Zod check on every month and day of sample years', () => {
    const zod = z.iso.date();
    for (const year of [
      0, 1, 4, 99, 100, 400, 1600, 1700, 1900, 1999, 2000, 2024, 2025, 2100, 2400, 9999,
    ])
      for (let month = 0; month <= 13; month += 1)
        for (let day = 0; day <= 32; day += 1) {
          const value = `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
          expect(isCalendarDate(value), value).toBe(zod.safeParse(value).success);
        }
  });
});
