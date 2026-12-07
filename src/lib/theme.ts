/**
 * Theme preference.
 *
 * APPROVED EXCEPTION to the no-browser-storage rule (SEC §06): this is the only
 * file allowed to use localStorage, and it may store exactly one key whose value
 * is the literal "dark" or "light". Never store credentials, tokens, keys or any
 * vault information here, and never add other keys.
 */

export type Theme = 'dark' | 'light';

export const DEFAULT_THEME: Theme = 'dark';
const STORAGE_KEY = 'nithly.theme';

export const isTheme = (value: unknown): value is Theme => {
  return value === 'dark' || value === 'light';
};

/** The saved preference, or dark. Anything other than "dark"/"light" is discarded. */
export const readStoredTheme = (): Theme => {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isTheme(stored)) return stored;
    if (stored !== null) window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable (private mode, disabled); dark is the default.
  }
  return DEFAULT_THEME;
};

/** Dark is the default in tokens.css; light is opted into with data-theme="light". */
export const applyTheme = (theme: Theme): void => {
  if (theme === 'light') {
    document.documentElement.dataset['theme'] = 'light';
  } else {
    delete document.documentElement.dataset['theme'];
  }
};

export const saveTheme = (theme: Theme): void => {
  if (!isTheme(theme)) throw new TypeError('Theme must be "dark" or "light"');
  applyTheme(theme);
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Not saved; the theme still applies for this visit.
  }
};
