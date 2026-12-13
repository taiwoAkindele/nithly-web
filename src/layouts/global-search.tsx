import * as React from 'react';
import { ArrowUpRightIcon, SearchIcon, XIcon } from 'lucide-react';
import { useNavigate } from 'react-router';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useConnectedRecords } from '@/records/connected-records';
import {
  recordKey,
  recordLabels,
  recordPath,
  searchRecords,
  type RecordSummary,
} from '@/records/model';
import { recordService } from '@/records/record-service';
import { RecordIcon } from '@/records/record-summary';
import { useVaultData } from '@/vault/vault-data';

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
  groups: SearchResults['groups'];
  activeId: string | undefined;
  optionId: (item: RecordSummary) => string;
  onHover: (item: RecordSummary) => void;
  onOpen: (item: RecordSummary) => void;
}) => {
  return (
    <div id={listboxId} role="listbox" aria-label="Results" className="space-y-4">
      {groups.map(({ vault, records }) => (
        <div key={vault.id} role="group" aria-labelledby={`${listboxId}-${vault.id}`}>
          <div
            id={`${listboxId}-${vault.id}`}
            className="mb-1 border-b border-divider px-3 pb-2 text-sm font-semibold text-muted-foreground"
          >
            {vault.name}
          </div>
          {records.map((item) => {
            const id = optionId(item);
            const active = id === activeId;
            return (
              <div
                key={recordKey(item.ref)}
                id={id}
                role="option"
                aria-selected={active}
                onMouseMove={() => onHover(item)}
                onClick={() => onOpen(item)}
                className={cn(
                  'group flex min-h-14 cursor-pointer items-center gap-3 rounded-md border border-transparent px-2.5 py-2 hover:bg-hover',
                  active && 'border-link/35 bg-hover',
                )}
              >
                <RecordIcon kind={item.presentation} />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 block break-words font-medium">{item.name}</span>
                  <span className="block truncate text-sm text-muted-foreground group-hover:text-foreground group-aria-selected:text-foreground">
                    {recordLabels[item.presentation]}
                    {item.category ? ` · ${item.category}` : ''}
                  </span>
                </span>
                <ArrowUpRightIcon
                  className={cn(
                    'size-4 shrink-0 text-link opacity-0 group-hover:opacity-100',
                    active && 'opacity-100',
                  )}
                  aria-hidden
                />
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
};

type SearchResults = ReturnType<typeof searchRecords>;
export type ReceivedSearch = {
  search: (query: string, rejected: ReadonlySet<string>) => SearchResults;
  resolve: (record: RecordSummary) => string | undefined;
};

const OwnedPalette = ({ openResult }: { openResult: (path: string) => void }) => {
  const { vaults } = useVaultData();
  const { catalog, ready, failed } = useConnectedRecords();
  return (
    <SearchPalette
      openResult={openResult}
      ready={ready}
      failed={failed}
      search={(query, rejected) =>
        searchRecords(
          rejected.size ? new Map([...catalog].filter(([key]) => !rejected.has(key))) : catalog,
          vaults ?? [],
          query,
          MAX_SEARCH_RESULTS,
        )
      }
      resolve={({ ref }) => (recordService.hasRecord(ref) ? recordPath(ref) : undefined)}
    />
  );
};

const SearchPalette = ({
  openResult,
  search,
  resolve,
  ready = true,
  failed = false,
  received = false,
}: ReceivedSearch & {
  openResult: (path: string) => void;
  ready?: boolean;
  failed?: boolean;
  received?: boolean;
}) => {
  const [query, setQuery] = React.useState('');
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [unavailable, setUnavailable] = React.useState(false);
  const [rejected, setRejected] = React.useState<ReadonlySet<string>>(() => new Set());
  const listboxId = React.useId();
  const { groups, total, shown, vaultCount } = search(query, rejected);
  const results = groups.flatMap((group) => group.records);
  const optionId = ({ ref }: RecordSummary) =>
    `${listboxId}-option-${ref.kind}-${ref.vaultId}-${ref.id}`;
  const active = results[Math.min(activeIndex, results.length - 1)];
  const activeId = active ? optionId(active) : undefined;
  const searching = query.trim().length > 0;

  React.useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: 'nearest' });
  }, [activeId]);

  const open = (item: RecordSummary) => {
    const path = resolve(item);
    const { ref } = item;
    if (!path) {
      setRejected((current) => new Set([...current, recordKey(ref)]));
      setUnavailable(true);
      return;
    }
    openResult(path);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (results.length === 0) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex(
        (current) =>
          (Math.min(current, results.length - 1) + step + results.length) % results.length,
      );
    } else if (event.key === 'Enter' && active) {
      event.preventDefault();
      open(active);
    }
  };

  return (
    <>
      <div className="flex shrink-0 items-center gap-2 border-b border-divider px-3 py-3 sm:px-4">
        <div className="relative min-w-0 flex-1">
          <SearchIcon
            data-slot="search-leading-icon"
            className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            type="search"
            role="combobox"
            aria-label={received ? 'Search shared information' : 'Search all vaults'}
            aria-expanded={results.length > 0}
            aria-controls={listboxId}
            aria-autocomplete="list"
            {...(activeId ? { 'aria-activedescendant': activeId } : {})}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
              setUnavailable(false);
            }}
            onKeyDown={onKeyDown}
            placeholder={received ? 'Search received records' : 'Search records, keys and tags'}
            autoComplete="off"
            spellCheck={false}
            className="min-h-12 w-full rounded-md border border-input bg-background pr-3 pl-11 text-base text-foreground placeholder:text-muted-foreground"
          />
        </div>
        <DialogClose asChild>
          <Button variant="ghost" size="icon" aria-label="Close search">
            <XIcon aria-hidden />
          </Button>
        </DialogClose>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {unavailable && (
          <p role="alert" className="p-3 text-sm">
            This record is no longer available.
          </p>
        )}
        {failed ? (
          <p className="py-12 text-center text-muted-foreground">Your records couldn’t load.</p>
        ) : !ready ? (
          <p className="py-12 text-center text-muted-foreground">Loading your records…</p>
        ) : !searching ? (
          <div className="px-4 py-10 text-center">
            <p className="font-medium">
              {received ? 'Search Shared with me' : 'Search every vault'}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {received ? 'Try a record name or category.' : 'Try a name, category or tag.'}
            </p>
          </div>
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
            (total === 0 ? 'No items found' : `${itemsLabel(total)} in ${vaultsLabel(vaultCount)}`)}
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
const SearchContext = React.createContext<(() => void) | null>(null);

export const GlobalSearchProvider = ({
  children,
  received,
}: {
  children: React.ReactNode;
  received?: ReceivedSearch;
}) => {
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);
  const returnFocus = React.useRef<HTMLElement | null>(null);
  const show = React.useCallback(() => {
    returnFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }, []);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || anotherDialogOpen()) return;

      const commandK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
      const slash =
        event.key === '/' && !event.ctrlKey && !event.metaKey && !isTyping(event.target);
      if (!commandK && !slash) return;

      event.preventDefault();
      show();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [show]);
  const openResult = (path: string) => {
    returnFocus.current = null;
    setOpen(false);
    void navigate(path);
  };

  return (
    <SearchContext.Provider value={show}>
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnFocus.current?.focus();
          }}
          className="top-3 bottom-auto flex max-h-[min(32rem,calc(100dvh-1.5rem))] min-h-32 flex-col gap-0 overflow-hidden p-0 data-[state=open]:slide-in-from-bottom-0 sm:top-16 sm:max-h-[min(32rem,calc(100dvh-5rem))] sm:max-w-2xl sm:translate-y-0 sm:p-0"
        >
          <DialogTitle className="sr-only">
            {received ? 'Search shared information' : 'Search all vaults'}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Searches record names and other approved details on this device.
          </DialogDescription>
          {open &&
            (received ? (
              <SearchPalette {...received} received openResult={openResult} />
            ) : (
              <OwnedPalette openResult={openResult} />
            ))}
        </DialogContent>
      </Dialog>
    </SearchContext.Provider>
  );
};

export const GlobalSearch = ({
  prominent = false,
  received = false,
}: {
  prominent?: boolean;
  received?: boolean;
}) => {
  const show = React.useContext(SearchContext);
  const shortcut = isMac() ? '⌘K' : 'Ctrl K';
  return (
    <div className="relative">
      <button
        type="button"
        onClick={show ?? undefined}
        aria-keyshortcuts="Control+K Meta+K /"
        className={cn(
          'inline-flex min-h-(--control-min-height) cursor-pointer items-center gap-2 rounded-md text-muted-foreground hover:bg-hover hover:text-foreground',
          prominent
            ? 'min-h-14 w-full border border-input bg-surface px-4 text-left sm:pr-20'
            : 'min-w-(--control-min-height) justify-center lg:w-80 lg:justify-start lg:border lg:border-input lg:bg-surface lg:pr-20 lg:pl-3',
        )}
      >
        <SearchIcon className="size-[1.125rem] shrink-0" aria-hidden />
        <span className={prominent ? 'flex-1' : 'sr-only lg:not-sr-only lg:text-left'}>
          {received
            ? 'Search shared information'
            : prominent
              ? 'Search your records'
              : 'Search all vaults'}
        </span>
      </button>
      <kbd
        className={cn(
          'pointer-events-none absolute top-1/2 hidden -translate-y-1/2 rounded border border-divider px-1 py-0.5 font-mono text-xs text-muted-foreground',
          prominent ? 'right-4 sm:inline' : 'right-3 lg:inline',
        )}
        aria-hidden
      >
        {shortcut}
      </kbd>
    </div>
  );
};
