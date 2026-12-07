import { useState } from 'react';
import { MenuIcon, MoonIcon, SunIcon } from 'lucide-react';
import { Logo } from '@/components/logo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useTheme } from '@/hooks/use-theme';
import { isTheme, type Theme } from '@/lib/theme';
import { BadgeSection, ButtonSection, InputSection, SecretSection } from './controls';
import { BrandSection, ColourSection, ShapeSection, TypographySection } from './foundations';
import { LayoutSection } from './layout';
import { CardSection, MenuDialogSection, NotificationSection, TableSection } from './patterns';

const sections = [
  { id: 'brand', label: 'Brand' },
  { id: 'colour', label: 'Colour' },
  { id: 'typography', label: 'Typography' },
  { id: 'shape', label: 'Shape & spacing' },
  { id: 'buttons', label: 'Buttons' },
  { id: 'inputs', label: 'Inputs & focus' },
  { id: 'secrets', label: 'Masked passwords' },
  { id: 'table', label: 'Item list' },
  { id: 'cards', label: 'Cards' },
  { id: 'overlays', label: 'Menus & dialogs' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'badges', label: 'Badges' },
  { id: 'layout', label: 'Responsive layout' },
];

const SectionNav = ({ onNavigate }: { onNavigate?: () => void }) => {
  return (
    <ul className="flex flex-col gap-0.5">
      {sections.map((section) => (
        <li key={section.id}>
          <a
            href={`#${section.id}`}
            onClick={onNavigate}
            className="flex min-h-10 items-center rounded-md px-3 text-[0.9375rem] text-muted-foreground no-underline transition-colors hover:bg-hover hover:text-foreground"
          >
            {section.label}
          </a>
        </li>
      ))}
    </ul>
  );
};

const ThemeSwitch = ({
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

export const StyleReferencePage = () => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useTheme();
  return (
    <>
      <a
        href="#main"
        className="sr-only z-[60] rounded-md bg-primary px-4 py-3 font-semibold text-primary-foreground no-underline focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-divider bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" className="px-3 lg:hidden">
                <MenuIcon aria-hidden />
                Menu
              </Button>
            </SheetTrigger>
            <SheetContent>
              <SheetTitle className="pt-2.5 pl-3">Sections</SheetTitle>
              <SheetDescription className="sr-only">
                Jump to a part of the design system
              </SheetDescription>
              <nav aria-label="Sections">
                <SectionNav onNavigate={() => setMenuOpen(false)} />
              </nav>
              <div className="mt-auto flex flex-col gap-2 border-t border-divider px-3 pt-4 sm:hidden">
                <p className="text-sm font-semibold text-muted-foreground">Theme</p>
                <ThemeSwitch theme={theme} setTheme={setTheme} />
              </div>
            </SheetContent>
          </Sheet>
          <Logo className="h-7 sm:h-8" />
          <Badge variant="outline" className="hidden sm:inline-flex">
            Design system
          </Badge>
          <div className="ml-auto hidden sm:block">
            <ThemeSwitch theme={theme} setTheme={setTheme} />
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl gap-10 px-4 sm:px-6">
        <nav
          aria-label="Sections"
          className="sticky top-20 hidden h-fit w-52 shrink-0 py-10 lg:block"
        >
          <SectionNav />
        </nav>

        <main id="main" tabIndex={-1} className="min-w-0 flex-1 py-8 outline-none sm:py-10">
          <div className="mb-10 flex flex-col gap-3">
            <h1 className="text-3xl font-semibold tracking-tight">Nithly design system</h1>
            <p className="max-w-2xl text-lg text-muted-foreground">
              The building blocks for every Nithly screen. Calm, clear and easy to use, whether or
              not you are technical. Switch between Dark and Light at the top.
            </p>
          </div>
          <div className="flex flex-col gap-14">
            <BrandSection />
            <ColourSection />
            <TypographySection />
            <ShapeSection />
            <Separator />
            <ButtonSection />
            <InputSection />
            <SecretSection />
            <Separator />
            <TableSection />
            <CardSection />
            <MenuDialogSection />
            <NotificationSection />
            <BadgeSection />
            <Separator />
            <LayoutSection />
          </div>
        </main>
      </div>
    </>
  );
};
