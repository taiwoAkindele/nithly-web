import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TrendChart } from './report-parts';

afterEach(cleanup);

/** The column each bar stands in, found by the count shown on hover. */
const columns = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>('.group')].map((column) => column.classList);

describe('the trend chart', () => {
  it('gives a day on its own the width of a bar, not of the chart', () => {
    const { container } = render(
      <TrendChart interval="day" series={[{ start: '2026-12-20', count: 4 }]} />,
    );
    expect(columns(container)).toHaveLength(1);
    expect(columns(container)[0]?.contains('max-w-12')).toBe(true);
    expect(screen.getByText(/: 4$/)).toBeDefined();
  });

  it('shares the whole width between several days', () => {
    const { container } = render(
      <TrendChart
        interval="day"
        series={[
          { start: '2026-12-20', count: 4 },
          { start: '2026-12-21', count: 0, counted: false },
        ]}
      />,
    );
    expect(columns(container)).toHaveLength(2);
    for (const column of columns(container)) {
      expect(column.contains('flex-1')).toBe(true);
      expect(column.contains('max-w-12')).toBe(false);
    }
  });
});
