import { useCallback, useState } from 'react';
import { applyTheme, readStoredTheme, saveTheme, type Theme } from '@/lib/theme';

export const useTheme = (): [Theme, (theme: Theme) => void] => {
  const [theme, setThemeState] = useState<Theme>(() => {
    const stored = readStoredTheme();
    applyTheme(stored);
    return stored;
  });
  const setTheme = useCallback((next: Theme) => {
    saveTheme(next);
    setThemeState(next);
  }, []);
  return [theme, setTheme];
};
