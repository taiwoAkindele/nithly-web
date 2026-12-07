import logoOnDark from '@/assets/brand/nithly-logo-dark.svg';
import logoOnLight from '@/assets/brand/nithly-logo-light.svg';
import logoDarkMono from '@/assets/brand/nithly-logo-dark-mono.svg';
import logoLightMono from '@/assets/brand/nithly-logo-light-mono.svg';
import mark from '@/assets/brand/nithly-mark.svg';
import appIconDark from '@/assets/brand/nithly-app-icon-dark.svg';
import appIconLight from '@/assets/brand/nithly-app-icon-light.svg';
import { Group, Panel, Section } from './section';

const LogoTile = ({ src, label, onDark }: { src: string; label: string; onDark: boolean }) => {
  return (
    <figure className="flex flex-col gap-2">
      <div
        className={
          onDark
            ? 'flex h-32 items-center justify-center rounded-md border border-divider bg-backdrop-dark p-6'
            : 'flex h-32 items-center justify-center rounded-md border border-divider bg-backdrop-light p-6'
        }
      >
        <img src={src} alt="" className="max-h-full w-auto max-w-full" />
      </div>
      <figcaption className="text-sm text-muted-foreground">{label}</figcaption>
    </figure>
  );
};

export const BrandSection = () => {
  return (
    <Section
      id="brand"
      title="Brand"
      description="The N-shaped padlock from the brand pack. Use the supplied SVGs as they are; never recolour, stretch or redraw them."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <LogoTile src={logoOnDark} label="Logo for dark backgrounds (default theme)" onDark />
        <LogoTile src={logoOnLight} label="Logo for light backgrounds" onDark={false} />
        <LogoTile src={logoDarkMono} label="Single-colour, dark backgrounds" onDark />
        <LogoTile src={logoLightMono} label="Single-colour, light backgrounds" onDark={false} />
      </div>
      <div className="mt-4 grid grid-cols-3 gap-4">
        <LogoTile src={mark} label="Mark" onDark />
        <LogoTile src={appIconDark} label="App icon, dark" onDark />
        <LogoTile src={appIconLight} label="App icon, light" onDark={false} />
      </div>
    </Section>
  );
};

const colours: {
  name: string;
  token: string;
  swatch: string;
  dark: string;
  light: string;
  use: string;
}[] = [
  {
    name: 'Background',
    token: '--background',
    swatch: 'bg-background',
    dark: '#0C111D',
    light: '#F8F9FC',
    use: 'Page',
  },
  {
    name: 'Surface',
    token: '--surface',
    swatch: 'bg-surface',
    dark: '#101828',
    light: '#FFFFFF',
    use: 'Cards, panels, inputs',
  },
  {
    name: 'Raised',
    token: '--raised',
    swatch: 'bg-raised',
    dark: '#1D2939',
    light: '#FFFFFF',
    use: 'Menus, dialogs, notifications',
  },
  {
    name: 'Text',
    token: '--foreground',
    swatch: 'bg-foreground',
    dark: '#F2F4F7',
    light: '#101828',
    use: 'Main text',
  },
  {
    name: 'Secondary text',
    token: '--muted-foreground',
    swatch: 'bg-muted-foreground',
    dark: '#98A2B3',
    light: '#667085',
    use: 'Hints, labels, captions',
  },
  {
    name: 'Divider',
    token: '--divider',
    swatch: 'bg-divider',
    dark: '#1D2939',
    light: '#E4E7EC',
    use: 'Lines between content',
  },
  {
    name: 'Input outline',
    token: '--input-border',
    swatch: 'bg-input',
    dark: '#7C879A',
    light: '#667085',
    use: 'Field borders',
  },
  {
    name: 'Electric Indigo',
    token: '--primary',
    swatch: 'bg-primary',
    dark: '#6355E7',
    light: '#6355E7',
    use: 'Main buttons, selected state',
  },
  {
    name: 'Indigo hover',
    token: '--primary-hover',
    swatch: 'bg-primary-hover',
    dark: '#5142D1',
    light: '#5142D1',
    use: 'Main button on hover',
  },
  {
    name: 'Link & focus',
    token: '--link / --ring',
    swatch: 'bg-link',
    dark: '#8F85F2',
    light: '#6355E7',
    use: 'Links, focus ring',
  },
  {
    name: 'Fresh Mint',
    token: '--accent',
    swatch: 'bg-mint',
    dark: '#2DD4BF',
    light: '#2DD4BF',
    use: 'Accent fills (Midnight text)',
  },
  {
    name: 'Success',
    token: '--success',
    swatch: 'bg-success',
    dark: '#2DD4BF',
    light: '#0F766E',
    use: 'Saved, Copied',
  },
  {
    name: 'Danger',
    token: '--danger',
    swatch: 'bg-destructive',
    dark: '#FDA29B',
    light: '#B42318',
    use: 'Errors, Delete',
  },
];

export const ColourSection = () => {
  return (
    <Section
      id="colour"
      title="Colour"
      description="Every colour comes from tokens.css. Swatches show the active theme; both values are listed. All text pairs meet WCAG 2.2 AA."
    >
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {colours.map((colour) => (
          <li
            key={colour.token}
            className="flex items-center gap-3 rounded-md border border-divider bg-surface p-3"
          >
            <span
              className={`size-12 shrink-0 rounded-md border border-divider ${colour.swatch}`}
              aria-hidden
            />
            <div className="min-w-0">
              <p className="font-semibold">{colour.name}</p>
              <p className="text-sm text-muted-foreground">{colour.use}</p>
              <p className="font-mono text-xs text-muted-foreground">
                {colour.token} ·{' '}
                {colour.dark === colour.light ? colour.dark : `${colour.dark} / ${colour.light}`}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
};

const typeScale = [
  {
    name: 'Page title',
    className: 'text-3xl font-semibold tracking-tight',
    spec: '30 / 36 · Semibold',
    sample: 'Your vault',
  },
  {
    name: 'Section title',
    className: 'text-xl font-semibold tracking-tight',
    spec: '20 / 28 · Semibold',
    sample: 'Recently used',
  },
  {
    name: 'Item title',
    className: 'text-base font-semibold',
    spec: '16 / 24 · Semibold',
    sample: 'Home Wi-Fi',
  },
  {
    name: 'Body',
    className: 'text-base',
    spec: '16 / 24 · Regular',
    sample: 'Everything you save is encrypted on this device before it is stored.',
  },
  {
    name: 'Small',
    className: 'text-[0.9375rem]',
    spec: '15 / 22 · Regular',
    sample: 'Last updated 2 days ago',
  },
  {
    name: 'Caption',
    className: 'text-sm text-muted-foreground',
    spec: '14 / 20 · Regular',
    sample: 'Use at least 12 characters.',
  },
  {
    name: 'Secret value',
    className: 'font-mono text-[0.9375rem]',
    spec: 'System monospace · 15',
    sample: 'AaBb 123 #@!% · 0 O · 1 l I',
  },
];

export const TypographySection = () => {
  return (
    <Section
      id="typography"
      title="Typography"
      description="Inter, served from this app (no external font services). Secret values use monospace so look-alike characters such as 0/O and 1/l/I are easy to tell apart."
    >
      <Panel className="divide-y divide-divider p-0 sm:p-0">
        {typeScale.map((entry) => (
          <div key={entry.name} className="grid gap-1 p-4 sm:grid-cols-[12rem_1fr] sm:gap-6 sm:p-5">
            <div>
              <p className="text-sm font-semibold">{entry.name}</p>
              <p className="text-xs text-muted-foreground">{entry.spec}</p>
            </div>
            <p className={entry.className}>{entry.sample}</p>
          </div>
        ))}
      </Panel>
    </Section>
  );
};

export const ShapeSection = () => {
  return (
    <Section
      id="shape"
      title="Shape & spacing"
      description="One corner radius (10px) on every box: buttons, fields, cards, menus, dialogs and badges. Controls are at least 44px tall so they are easy to tap."
    >
      <div className="flex flex-wrap items-end gap-4">
        <Group title="Radius 10px">
          <div className="size-20 rounded-md border-2 border-primary bg-primary/20" aria-hidden />
        </Group>
        <Group title="Control height 44px">
          <div className="flex h-11 w-32 items-center justify-center rounded-md border border-input text-sm text-muted-foreground">
            44px
          </div>
        </Group>
        <Group title="Spacing (4px steps)">
          <div className="flex items-end gap-2" aria-hidden>
            {[1, 2, 3, 4, 6, 8].map((step) => (
              <div key={step} className="flex flex-col items-center gap-1">
                <div className="w-4 rounded-md bg-link" style={{ height: step * 4 }} />
                <span className="text-xs text-muted-foreground">{step * 4}</span>
              </div>
            ))}
          </div>
        </Group>
      </div>
    </Section>
  );
};
