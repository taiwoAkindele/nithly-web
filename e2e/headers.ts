import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';

type HeaderPolicy = {
  headers: Record<string, string>;
  cache: { immutablePrefix: string; immutable: string; default: string };
};

/** The dashboard's header policy, as every host must apply it. */
export const headerPolicy = JSON.parse(
  readFileSync(new URL('../deploy/security-headers.json', import.meta.url), 'utf8'),
) as HeaderPolicy;

declare global {
  interface Window {
    nithlyCspViolations?: string[];
  }
}

/** Records every Content Security Policy violation the page reports, from its first script on. */
export const watchCsp = (page: Page) =>
  page.addInitScript(() => {
    window.nithlyCspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.nithlyCspViolations?.push(
        `${event.effectiveDirective} blocked ${event.blockedURI || 'inline'}`,
      );
    });
  });

/** Nothing the page did since it loaded was refused by its Content Security Policy. */
export const expectNoCspViolations = async (page: Page, where: string) => {
  const found = await page.evaluate(() => window.nithlyCspViolations ?? []);
  expect.soft(found, `Content Security Policy violations on ${where}`).toEqual([]);
};
