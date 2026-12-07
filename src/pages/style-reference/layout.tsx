import * as React from 'react';
import {
  LockIcon,
  MenuIcon,
  MonitorIcon,
  PlusIcon,
  SearchIcon,
  SmartphoneIcon,
  TabletIcon,
} from 'lucide-react';
import mark from '@/assets/brand/nithly-mark.svg';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { Section } from './section';
import { sampleItems } from './sample-data';

const widths = { phone: 375, tablet: 768, desktop: null } as const;
type Width = keyof typeof widths;

const isWidth = (value: string): value is Width => Object.hasOwn(widths, value);

/**
 * A miniature vault screen that reflows by the width of its frame (container
 * queries), so the three layouts can be compared without resizing the browser.
 * Decorative only: it is hidden from screen readers and keyboard.
 */
const VaultPreview = () => {
  const vaults = ['All items', 'Personal', 'Family', 'Work'];
  return (
    <div className="@container" aria-hidden inert>
      <div className="flex min-h-104 bg-background text-foreground">
        <aside className="hidden w-56 shrink-0 flex-col gap-1 border-r border-divider bg-surface p-3 @3xl:flex">
          <div className="mb-3 flex items-center gap-2 px-2 pt-1">
            <img src={mark} alt="" className="h-6 w-auto" />
            <span className="font-semibold">Nithly</span>
          </div>
          {vaults.map((vault, index) => (
            <span
              key={vault}
              className={cn(
                'flex min-h-11 items-center rounded-md px-3 text-[0.9375rem]',
                index === 0 ? 'bg-hover font-semibold' : 'text-muted-foreground',
              )}
            >
              {vault}
            </span>
          ))}
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2 border-b border-divider p-3">
            <Button variant="ghost" className="px-3 @3xl:hidden" tabIndex={-1}>
              <MenuIcon />
              Menu
            </Button>
            <div className="relative min-w-0 flex-1">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Search" className="pl-9" tabIndex={-1} />
            </div>
            <Button tabIndex={-1}>
              <PlusIcon />
              Add
            </Button>
            <Button variant="secondary" tabIndex={-1} className="hidden @xl:inline-flex">
              <LockIcon />
              Lock
            </Button>
          </div>
          <div className="flex flex-col gap-2 p-3 @2xl:gap-0 @2xl:p-0">
            {sampleItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 rounded-md border border-divider bg-surface p-3 @2xl:rounded-none @2xl:border-x-0 @2xl:border-t-0 @2xl:bg-transparent @2xl:px-4"
              >
                <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground">
                  {item.name.charAt(0)}
                </span>
                <div className="flex min-w-0 flex-1 flex-col @2xl:flex-row @2xl:items-center @2xl:gap-4">
                  <span className="truncate font-semibold @2xl:w-40">{item.name}</span>
                  <span className="truncate text-sm text-muted-foreground @2xl:flex-1">
                    {item.username}
                  </span>
                </div>
                <span className="hidden font-mono text-sm tracking-wider text-muted-foreground @lg:inline">
                  ••••••••••••
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const LayoutSection = () => {
  const [width, setWidth] = React.useState<Width>('desktop');
  const px = widths[width];
  return (
    <Section
      id="layout"
      title="Responsive layout"
      description="Designed for phones first. Phones (under 640px) get one column, a menu button and cards. Tablets (640–1023px) get more room and tables. Desktops (1024px and up) show the vault list in a sidebar."
    >
      <ToggleGroup
        type="single"
        value={width}
        onValueChange={(value) => isWidth(value) && setWidth(value)}
        aria-label="Preview width"
        className="mb-4"
      >
        <ToggleGroupItem value="phone">
          <SmartphoneIcon aria-hidden />
          Phone
        </ToggleGroupItem>
        <ToggleGroupItem value="tablet">
          <TabletIcon aria-hidden />
          Tablet
        </ToggleGroupItem>
        <ToggleGroupItem value="desktop">
          <MonitorIcon aria-hidden />
          Desktop
        </ToggleGroupItem>
      </ToggleGroup>
      <div className="overflow-x-auto rounded-md border border-divider bg-raised p-2 sm:p-4">
        <div
          className="mx-auto overflow-hidden rounded-md border border-divider transition-[max-width] duration-300"
          style={{ maxWidth: px ?? '100%' }}
        >
          <VaultPreview />
        </div>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Preview only{px ? ` · ${px}px wide` : ''}. Resize your browser to see this page adapt the
        same way.
      </p>
    </Section>
  );
};
