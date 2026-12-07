import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyTheme, readStoredTheme, saveTheme } from './theme';

describe('theme preference', () => {
  beforeEach(() => {
    localStorage.clear();
    applyTheme('dark');
  });
  afterEach(() => localStorage.clear());

  it('defaults to dark when nothing is stored', () => {
    expect(readStoredTheme()).toBe('dark');
  });

  it('round-trips the two allowed values', () => {
    saveTheme('light');
    expect(readStoredTheme()).toBe('light');
    expect(document.documentElement.dataset['theme']).toBe('light');
    saveTheme('dark');
    expect(readStoredTheme()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBeUndefined();
  });

  it('discards any other stored value and falls back to dark', () => {
    localStorage.setItem('nithly.theme', 'secret-value');
    expect(readStoredTheme()).toBe('dark');
    expect(localStorage.getItem('nithly.theme')).toBeNull();
  });

  it('refuses to save anything other than "dark" or "light"', () => {
    expect(() => saveTheme('blue' as never)).toThrow(TypeError);
    expect(localStorage.length).toBe(0);
  });

  it('stores only its single key', () => {
    saveTheme('light');
    expect(Object.keys(localStorage)).toEqual(['nithly.theme']);
  });
});
