import * as React from 'react';
import { SearchIcon } from 'lucide-react';
import { useNavigate } from 'react-router';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { LetterIcon } from '@/layouts/page-header';
import { cn } from '@/lib/utils';
import { itemPath } from '@/pages/vaults/item-list';
import type { VaultItem } from '@/vault/item-service';
import { searchAllVaults, useVaultData, type SearchGroup } from '@/vault/vault-data';

/** Enough to find something; more only slows the list down. */
export const MAX_SEARCH_RESULTS = 50;

const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

/** True while someone is typing, so "/" goes into the field and doesn't open search. */
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

const anotherDialogOpen = () =>
  document.querySelector('[role="dialog"], [role="alertdialog"]') !== null;

const itemsLabel = (count: number) => `${count} ${count === 1 ? 'item' : 'items'}`;
const vaultsLabel = (count: number) => `${count} ${count === 1 ? 'vault' : 'vaults'}`;

/** The line beside a result: a single value's key, or a group's field labels. Never a value. */
const summaryOf = (item: VaultItem) =>
  item.kind === 'single'
    ? (item.fields[0]?.label ?? '')
    : item.fields.map((field) => field.label).join(', ');

const Key = ({ children }: { children: React.ReactNode }) => {
  return (
    <kbd className="inline-flex min-w-6 items-center justify-center rounded border border-divider bg-surface px-1.5 font-sans text-xs text-foreground">
      {children}
    </kbd>
  );
};

const Results = ({
  listboxId,
  groups,
  activeId,
  optionId,
  onHover,
  onOpen,
}: {
  listboxId: string;
  groups: SearchGroup[];
  activeId: string | undefined;
  optionId: (item: VaultItem) => string;
  onHover: (item: VaultItem) => void;
  onOpen: (item: VaultItem) => void;
}) => {
  return (
    <div id={listboxId} role="listbox" aria-label="Results" className="flex flex-col gap-4">
      {groups.map(({ vault, items }) => (
        <div key={vault.id} role="group" aria-labelledby={`${listboxId}-${vault.id}`}>
          <div
            id={`${listboxId}-${vault.id}`}
            className="mb-1.5 px-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
          >
            {vault.name}
          </div>
          {items.map((item) => {
            const id = optionId(item);
            const active = id === activeId;
            return (
              <div
                key={item.id}
                id={id}
                role="option"
                aria-selected={active}
                onMouseMove={() => onHover(item)}
                onClick={() => onOpen(item)}
                className={cn(
                  'flex min-h-14 cursor-pointer items-center gap-3 rounded-md px-3 py-2',
                  active && 'bg-hover',
                )}
              >
                <LetterIcon name={item.name} />
                <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-3">
                  <span className="truncate font-semibold">{item.name}</span>
                  <span className="truncate text-sm text-muted-foreground sm:ml-auto">
                    {summaryOf(item)}
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
};

/** The palette itself: the field on top, results under it, key hints at the bottom. */
const SearchPalette = ({ close }: { close: () => void }) => {
  const navigate = useNavigate();
  const { vaults, items } = useVaultData();
  const [query, setQuery] = React.useState('');
  const [activeIndex, setActiveIndex] = React.useState(0);
  const listboxId = React.useId();

  const { groups, total, shown } =
    vaults && items
      ? searchAllVaults(vaults, items, query, MAX_SEARCH_RESULTS)
      : { groups: [], total: 0, shown: 0 };
  const results = groups.flatMap((group) => group.items);
  const optionId = (item: VaultItem) => `${listboxId}-option-${item.id}`;
  const active = results[Math.min(activeIndex, results.length - 1)];
  const activeId = active ? optionId(active) : undefined;
  const searching = query.trim().length > 0;

  React.useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: 'nearest' });
  }, [activeId]);

  const open = (item: VaultItem) => {
    close();
    navigate(itemPath(item));
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (results.length === 0) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((current) => (current + step + results.length) % results.length);
    } else if (event.key === 'Enter' && active) {
      event.preventDefault();
      open(active);
    }
  };

  return (
    <>
      <div className="relative border-b border-divider p-3">
        <SearchIcon
          className="pointer-events-none absolute top-1/2 left-7 size-5 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <input
          type="search"
          role="combobox"
          aria-label="Search all vaults"
          aria-expanded={results.length > 0}
          aria-controls={listboxId}
          aria-autocomplete="list"
          {...(activeId ? { 'aria-activedescendant': activeId } : {})}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Search names, keys and tags"
          autoComplete="off"
          spellCheck={false}
          className="min-h-12 w-full rounded-md border border-input bg-surface pr-3 pl-11 text-base text-foreground placeholder:text-muted-foreground"
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {!vaults || !items ? (
          <p className="py-12 text-center text-muted-foreground">Loading your vaults…</p>
        ) : !searching ? (
          <p className="py-12 text-center text-muted-foreground">Search every vault</p>
        ) : total === 0 ? (
          <p className="py-12 text-center text-muted-foreground">No results for “{query.trim()}”</p>
        ) : (
          <>
            <Results
              listboxId={listboxId}
              groups={groups}
              activeId={activeId}
              optionId={optionId}
              onHover={(item) => setActiveIndex(results.indexOf(item))}
              onOpen={open}
            />
            {shown < total && (
              <p className="px-3 pt-4 text-sm text-muted-foreground">
                Showing {shown} of {total}. Keep typing to narrow it down.
              </p>
            )}
          </>
        )}
        <p role="status" className="sr-only">
          {searching &&
            (total === 0
              ? 'No items found'
              : `${itemsLabel(total)} in ${vaultsLabel(groups.length)}`)}
        </p>
      </div>

      <div
        className="hidden items-center gap-5 border-t border-divider px-4 py-3 text-xs text-muted-foreground sm:flex"
        aria-hidden
      >
        <span className="flex items-center gap-1.5">
          <Key>↵</Key> to open
        </span>
        <span className="flex items-center gap-1.5">
          <Key>↑</Key>
          <Key>↓</Key> to move
        </span>
        <span className="ml-auto flex items-center gap-1.5">
          <Key>Esc</Key> to close
        </span>
      </div>
    </>
  );
};

/**
 * Searches names, keys and tags across every vault, on this device only (PRD
 * P-05, SAD §05). The search term stays in memory: never in the address, never
 * saved, and gone when the palette closes or the vault locks. No recent
 * searches are kept: they would be item names on screen for anyone nearby.
 */
export const GlobalSearch = () => {
  const [open, setOpen] = React.useState(false);
  const shortcut = isMac() ? '⌘K' : 'Ctrl K';

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || anotherDialogOpen()) return;

      const commandK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
      const slash =
        event.key === '/' && !event.ctrlKey && !event.metaKey && !isTyping(event.target);
      if (!commandK && !slash) return;

      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-keyshortcuts="Control+K Meta+K /"
        className="inline-flex min-h-(--control-min-height) min-w-(--control-min-height) cursor-pointer items-center justify-center gap-2 rounded-md text-muted-foreground transition-colors hover:bg-hover hover:text-foreground sm:w-72 sm:justify-start sm:border sm:border-input sm:bg-surface sm:px-3 md:w-md"
      >
        <SearchIcon className="size-[1.125rem] shrink-0" aria-hidden />
        <span className="sr-only sm:not-sr-only sm:flex-1 sm:text-left">Search all vaults</span>
        <kbd
          className="hidden rounded border border-divider px-1.5 font-sans text-xs sm:inline"
          aria-hidden
        >
          {shortcut}
        </kbd>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          className="flex h-[min(34rem,calc(100dvh-1rem))] flex-col gap-0 overflow-hidden p-0 sm:top-16 sm:h-[min(34rem,calc(100dvh-8rem))] sm:max-w-2xl sm:translate-y-0 sm:p-0"
        >
          <DialogTitle className="sr-only">Search all vaults</DialogTitle>
          <DialogDescription className="sr-only">
            Searches names, keys and tags on this device. Values are never searched.
          </DialogDescription>
          {open && <SearchPalette close={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
};
