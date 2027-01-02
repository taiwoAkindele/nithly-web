import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import page from '../../index.html?raw';
import script from '../../public/assets/theme.v1.js?raw';
import { applyTheme, readStoredTheme, saveTheme } from './theme';

describe('theme preference', () => {
  beforeEach(() => {
    localStorage.clear();
    applyTheme('light');
  });
  afterEach(() => localStorage.clear());

  it('defaults to light when nothing is stored, without storing it', () => {
    expect(readStoredTheme()).toBe('light');
    expect(localStorage.length).toBe(0);
  });

  it('round-trips the two allowed values', () => {
    saveTheme('dark');
    expect(readStoredTheme()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    saveTheme('light');
    expect(readStoredTheme()).toBe('light');
    expect(document.documentElement.dataset['theme']).toBeUndefined();
  });

  it('discards any other stored value and falls back to light', () => {
    localStorage.setItem('nithly.theme', 'secret-value');
    expect(readStoredTheme()).toBe('light');
    expect(localStorage.getItem('nithly.theme')).toBeNull();
  });

  it('refuses to save anything other than "dark" or "light"', () => {
    expect(() => saveTheme('blue' as never)).toThrow(TypeError);
    expect(localStorage.length).toBe(0);
  });

  it('stores only its single key', () => {
    saveTheme('dark');
    expect(Object.keys(localStorage)).toEqual(['nithly.theme']);
  });
});

describe('the script before the first paint', () => {
  /** What a visitor sees of the theme: the attribute, and what the browser is told. */
  const shown = () => ({
    theme: document.documentElement.dataset['theme'],
    meta: [...document.querySelectorAll('meta')].map((meta) => meta.outerHTML),
  });
  const freshPage = () => {
    delete document.documentElement.dataset['theme'];
    document.head.innerHTML = (
      page.match(/<meta name="(color-scheme|theme-color)"[^>]+>/g) ?? []
    ).join('');
    expect(document.querySelectorAll('meta')).toHaveLength(2);
  };
  afterEach(() => {
    document.head.innerHTML = '';
    applyTheme('light');
    localStorage.clear();
  });

  it.each(['dark', 'light', 'secret-value', null])('agrees with the app about %s', (stored) => {
    const store = () => {
      localStorage.clear();
      if (stored) localStorage.setItem('nithly.theme', stored);
    };
    store();
    freshPage();
    window.eval(script);
    const early = shown();
    store();
    freshPage();
    applyTheme(readStoredTheme());
    expect(early).toEqual(shown());
  });

  it('comes before the app, which the page loads by this name', () => {
    expect(page.indexOf('<script src="/assets/theme.v1.js"></script>')).toBeGreaterThan(-1);
    expect(page.indexOf('theme.v1.js')).toBeLessThan(page.indexOf('/src/main.tsx'));
  });

  it('gets a new file name when it changes, because hosts cache it for a year', async () => {
    const bytes = new TextEncoder().encode(script.replaceAll('\r\n', '\n'));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    expect([...digest.slice(0, 6)].map((byte) => byte.toString(16).padStart(2, '0')).join('')).toBe(
      '2f8a94005584',
    );
  });
});
