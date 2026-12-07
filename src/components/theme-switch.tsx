import { MoonIcon, SunIcon } from 'lucide-react';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { isTheme, type Theme } from '@/lib/theme';

/** Dark / Light switch. Pair it with useTheme(). */
export const ThemeSwitch = ({
  theme,
  setTheme,
}: {
  theme: Theme;
  setTheme: (nextTheme: Theme) => void;
}) => {
  return (
    <ToggleGroup
      type="single"
      value={theme}
      onValueChange={(value) => isTheme(value) && setTheme(value)}
      aria-label="Theme"
    >
      <ToggleGroupItem value="dark">
        <MoonIcon aria-hidden />
        Dark
      </ToggleGroupItem>
      <ToggleGroupItem value="light">
        <SunIcon aria-hidden />
        Light
      </ToggleGroupItem>
    </ToggleGroup>
  );
};
