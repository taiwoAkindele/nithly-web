import { render } from '@testing-library/react';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { App } from '@/App';
import { sampleItems } from './sample-data';

describe('Style reference page', () => {
  it('has no automatically detectable accessibility violations', async () => {
    const { container } = render(<App />);
    const results = await axe.run(container, {
      // jsdom has no layout or computed colours; contrast was checked separately.
      rules: { 'color-contrast': { enabled: false } },
    });
    const summary = results.violations.map((v) => `${v.id}: ${v.nodes.length} node(s) — ${v.help}`);
    expect(summary).toEqual([]);
  });

  it('keeps every sample password masked until the user reveals it', () => {
    const { container } = render(<App />);
    for (const item of sampleItems) {
      expect(container.textContent).not.toContain(item.password);
    }
  });
});
