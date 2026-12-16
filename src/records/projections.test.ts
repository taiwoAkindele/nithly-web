import { describe, expect, it, vi } from 'vitest';
import { createProjections } from './connected-records';

describe('shared projections', () => {
  it('reuses a view only while every input is the same object', () => {
    const projections = createProjections();
    const records = [{ id: 'a' }];
    const reminders = [{ id: 'r' }];
    const compute = vi.fn(() => ({ rows: records.length }));
    const first = projections.remember('maintenance', [records, reminders, '2026-12-14'], compute);
    expect(projections.remember('maintenance', [records, reminders, '2026-12-14'], compute)).toBe(
      first,
    );
    expect(compute).toHaveBeenCalledTimes(1);

    // A changed record list, reminder list or calendar date recomputes.
    projections.remember('maintenance', [[...records], reminders, '2026-12-14'], compute);
    projections.remember('maintenance', [records, [...reminders], '2026-12-14'], compute);
    projections.remember('maintenance', [records, reminders, '2026-12-15'], compute);
    expect(compute).toHaveBeenCalledTimes(4);
  });

  it('keeps only the latest value per name, and stores never share values', () => {
    const one = createProjections();
    const other = createProjections();
    const inputs = [new Set<string>()];
    one.remember('maintenance', inputs, () => 'first account');
    expect(other.remember('maintenance', inputs, () => 'second account')).toBe('second account');
    one.remember('maintenance', [new Set<string>()], () => 'after a dismissal');
    expect(one.remember('maintenance', inputs, () => 'recomputed')).toBe('recomputed');
  });
});
