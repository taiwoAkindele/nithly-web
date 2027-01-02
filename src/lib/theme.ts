/**
 * Theme preference.
 *
 * APPROVED EXCEPTION to the no-browser-storage rule (SEC §06): this is the only
 * file allowed to store anything there, and it may store exactly one key whose value
 * is the literal "dark" or "light". Never store credentials, tokens, keys or any
 * vault information here, and never add other keys.
 * public/assets/theme.v1.js reads the same key before the first paint.
 */

export type Theme = 'dark' | 'light';

export const DEFAULT_THEME: Theme = 'light';
const STORAGE_KEY = 'nithly.theme';

export const isTheme = (value: unknown): value is Theme => {
  return value === 'dark' || value === 'light';
};

/** The saved preference, or light. Anything other than "dark"/"light" is discarded. */
export const readStoredTheme = (): Theme => {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isTheme(stored)) return stored;
    if (stored !== null) window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable (private mode, disabled); light is the default.
  }
  return DEFAULT_THEME;
};

/** The page background of each theme (--background), for the browser's own bar on phones. */
const barColors = { light: '#f7f8fc', dark: '#111427' } as const;

const setMeta = (name: string, content: string) =>
  document.querySelector(`meta[name="${name}"]`)?.setAttribute('content', content);

/** Light is the default in tokens.css; dark is opted into with data-theme="dark". */
export const applyTheme = (theme: Theme): void => {
  if (theme === 'dark') {
    document.documentElement.dataset['theme'] = 'dark';
  } else {
    delete document.documentElement.dataset['theme'];
  }
  setMeta('color-scheme', theme);
  setMeta('theme-color', barColors[theme]);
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
