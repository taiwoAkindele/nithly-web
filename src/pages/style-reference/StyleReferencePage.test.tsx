import { render } from '@testing-library/react';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { AppProviders } from '@/app-providers';
import { StyleReferencePage } from './StyleReferencePage';
import { sampleItems } from './sample-data';

// App now holds the routes; render the reference page directly, inside the same providers.
const renderPage = () =>
  render(
    <AppProviders>
      <StyleReferencePage />
    </AppProviders>,
  );

describe('Style reference page', () => {
  it('has no automatically detectable accessibility violations', async () => {
    const { container } = renderPage();
    const results = await axe.run(container, {
      // jsdom has no layout or computed colours; contrast was checked separately.
      rules: { 'color-contrast': { enabled: false } },
    });
    const summary = results.violations.map((v) => `${v.id}: ${v.nodes.length} node(s) — ${v.help}`);
    expect(summary).toEqual([]);
  });

  it('keeps every sample password masked until the user reveals it', () => {
    const { container } = renderPage();
    for (const item of sampleItems) {
      expect(container.textContent).not.toContain(item.password);
    }
  });
});
