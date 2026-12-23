import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** WCAG 2.2 AA, the target for core flows. Reports every violation with where it is. */
export const expectAccessible = async (page: Page, where: string) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const found = violations.map(
    ({ id, impact, nodes }) =>
      `${impact ?? 'unknown'} ${id}: ${nodes.map((node) => node.target.join(' ')).join(', ')}`,
  );
  expect.soft(found, `accessibility problems on ${where}`).toEqual([]);
};

/** Nothing wider than the screen: a page scrolls up and down, never sideways. */
export const expectNoSidewaysScroll = async (page: Page, where: string) => {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect.soft(overflow, `sideways scroll on ${where}`).toBeLessThanOrEqual(0);
};

/** The focused element: its focus slot, whether it matches :focus-visible, and its outline. */
export const focusedElement = (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    if (!element || element === document.body) return null;
    return {
      slot: element.getAttribute('data-slot'),
      focusVisible: element.matches(':focus-visible'),
      outline: getComputedStyle(element).outlineStyle,
    };
  });

/**
 * The page's heading has focus, so screen readers announce the page, and shows no ring: it isn't
 * a control (src/styles/tokens.css).
 */
export const expectHeadingFocused = async (page: Page, where: string) => {
  const focused = await focusedElement(page);
  expect.soft(focused?.slot, `heading focus on ${where}`).toBe('page-heading');
  expect.soft(focused?.outline, `focus ring on the heading on ${where}`).toBe('none');
};
