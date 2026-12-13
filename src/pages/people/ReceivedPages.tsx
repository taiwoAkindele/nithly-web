import * as React from 'react';
import { LockIcon } from 'lucide-react';
import { Link, Outlet, useParams } from 'react-router';
import { useSession } from '@/auth/session';
import { Logo } from '@/components/logo';
import { SkipLink } from '@/components/skip-link';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  GlobalSearch,
  GlobalSearchProvider,
  MAX_SEARCH_RESULTS,
  type ReceivedSearch,
} from '@/layouts/global-search';
import { PageHeader } from '@/layouts/page-header';
import { AuthScreen } from '@/pages/auth/auth-screen';
import { recordKey, recordLabels, type RecordSummary } from '@/records/model';
import { useTheme } from '@/hooks/use-theme';
import { ThemeSwitch } from '@/components/theme-switch';
import { expiryLabel, receivedPath, RecordDisclosure } from '@/sharing/record-disclosure';
import { sharingService } from '@/sharing/sharing-service';
import { useSharingActor, useSharingChanges } from '@/sharing/use-sharing';
import type { Actor, SharedFile, SharedRecord } from '@/sharing/model';
import { downloadSample } from '@/attachments/download-attachment';

export const RecipientUnlock = () => {
  const { unlock, signOut } = useSession();
  return (
    <AuthScreen
      title="Recipient workspace locked"
      description="Unlock your synthetic recipient session to continue."
      icon={LockIcon}
    >
      <Button onClick={unlock}>Unlock demo workspace</Button>
      <Button variant="secondary" onClick={signOut}>
        Sign out
      </Button>
    </AuthScreen>
  );
};

export const RecipientShell = () => {
  const actor = useSharingActor();
  useSharingChanges();
  const { lock, signOut } = useSession();
  const [theme, setTheme] = useTheme();
  const search: ReceivedSearch = (() => {
    const index: readonly RecordSummary[] = sharingService.receivedIndex(actor).map((entry) => ({
      ref: { id: entry.id, vaultId: entry.shareId, kind: entry.kind },
      name: entry.title,
      presentation: entry.kind,
      category: entry.category,
      sender: entry.sender,
      tags: [],
      vaultName: '',
      searchText: [entry.title, entry.category, recordLabels[entry.kind]]
        .join(' ')
        .toLocaleLowerCase(),
    }));
    return {
      search: (query, rejected) => {
        const needle = query.trim().toLocaleLowerCase();
        const rank = ({ name }: RecordSummary) => {
          const text = name.toLocaleLowerCase();
          return text === needle ? 0 : text.startsWith(needle) ? 1 : text.includes(needle) ? 2 : 3;
        };
        const matches = needle
          ? index
              .filter(
                (entry) => !rejected.has(recordKey(entry.ref)) && entry.searchText.includes(needle),
              )
              .sort((a, b) => rank(a) - rank(b))
          : [];
        const records = matches.slice(0, MAX_SEARCH_RESULTS);
        return {
          groups: records.length
            ? [{ vault: { id: 'received', name: 'Shared with me' }, records }]
            : [],
          total: matches.length,
          shown: records.length,
          vaultCount: 0,
        };
      },
      resolve: ({ ref }) =>
        sharingService.resolveRecord(actor, ref.vaultId, ref.id)
          ? receivedPath(ref.vaultId, ref.id)
          : undefined,
    };
  })();

  return (
    <GlobalSearchProvider received={search}>
      <SkipLink />
      <header className="border-b border-divider bg-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <Link to="/received">
            <Logo className="h-6" />
          </Link>
          <div className="flex flex-wrap items-center gap-1">
            <GlobalSearch received />
            <Button variant="ghost" onClick={lock}>
              Lock
            </Button>
            <Button variant="ghost" onClick={signOut}>
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto grid w-full max-w-4xl min-w-0 gap-4 px-4 py-6 sm:px-6 sm:py-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground wrap-anywhere">
            Demo recipient · {actor?.profile.name}
          </p>
          <ThemeSwitch theme={theme} setTheme={setTheme} />
        </div>
        <Outlet />
      </main>
    </GlobalSearchProvider>
  );
};

const pageSize = 15;
export const ReceivedPage = () => {
  const actor = useSharingActor();
  useSharingChanges();
  const { records, unavailable } = sharingService.received(actor);
  const [shown, setShown] = React.useState(pageSize);
  const [historyShown, setHistoryShown] = React.useState(pageSize);
  return (
    <div>
      <PageHeader
        title="Shared with me"
        description="Open the information and files that people have shared with you."
      />
      {records.length ? (
        <ul className="divide-y divide-divider rounded-md border border-divider bg-surface">
          {records.slice(0, shown).map((record) => (
            <li key={record.id}>
              <Link
                className="block wrap-anywhere p-4 no-underline hover:bg-hover"
                to={receivedPath(record.shareId, record.id)}
              >
                <p className="font-semibold text-foreground">{record.snapshot.title}</p>
                <p className="text-sm text-muted-foreground">
                  From {record.sender} · {recordLabels[record.snapshot.kind]} ·{' '}
                  {expiryLabel(record.expiresAt)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-md border border-divider p-4 text-muted-foreground">
          Nothing is currently available to this account.
        </p>
      )}
      {records.length > shown && (
        <Button className="mt-3" variant="secondary" onClick={() => setShown(shown + pageSize)}>
          Show more records
        </Button>
      )}
      {unavailable.length > 0 && (
        <details className="mt-4 rounded-md border border-divider p-4">
          <summary className="cursor-pointer font-semibold">Unavailable shares</summary>
          <ul className="mt-2 space-y-2 text-sm text-muted-foreground">
            {unavailable.slice(0, historyShown).map((entry) => (
              <li className="wrap-anywhere" key={entry.id}>
                From {entry.sender} · {entry.status}
              </li>
            ))}
          </ul>
          {unavailable.length > historyShown && (
            <Button
              className="mt-3"
              variant="secondary"
              onClick={() => setHistoryShown(historyShown + pageSize)}
            >
              Show more unavailable shares
            </Button>
          )}
        </details>
      )}
    </div>
  );
};

const FilePreview = ({
  actor,
  record,
  file,
}: {
  actor: Actor;
  record: SharedRecord;
  file: SharedFile;
}) => {
  const { shareId, id: entryId } = record;
  const { id, format, label, number } = file;
  const read = React.useCallback(
    () => sharingService.readAttachment(actor, shareId, entryId, id),
    [actor, shareId, entryId, id],
  );
  const lifetime = React.useRef<AbortController | undefined>(undefined);
  const [loaded, setLoaded] = React.useState<{ image?: string; text?: string; failed?: boolean }>();
  const [error, setError] = React.useState(false);
  React.useEffect(() => {
    if (!read()) return;
    const controller = new AbortController();
    lifetime.current = controller;
    let live = true;
    let url: string | undefined;
    const release = () => {
      live = false;
      if (url) {
        URL.revokeObjectURL(url);
        url = undefined;
      }
    };
    const revoke = () => {
      controller.abort();
      release();
    };
    const unsubscribe = sharingService.subscribe(() => {
      if (!read()) revoke();
    });
    actor.signal.addEventListener('abort', revoke, { once: true });
    void import('@/attachments/fixtures')
      .then(({ samplePreview }) => {
        if (!live || !read()) return;
        const result = samplePreview(format);
        if (result.kind === 'image') {
          url = URL.createObjectURL(result.blob);
          setLoaded({ image: url });
        } else if (result.kind === 'text') setLoaded({ text: result.text });
        else setLoaded({});
      })
      .catch(() => {
        if (live) setLoaded({ failed: true });
      });
    return () => {
      actor.signal.removeEventListener('abort', revoke);
      unsubscribe();
      revoke();
      if (lifetime.current === controller) lifetime.current = undefined;
    };
  }, [actor, read, format]);
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {label} · Version {number}
        </DialogTitle>
        <DialogDescription>
          Synthetic preview and download of the file version the sender shared.
        </DialogDescription>
      </DialogHeader>
      {!loaded ? (
        <p role="status">Loading preview…</p>
      ) : loaded.image ? (
        <img
          src={loaded.image}
          alt="Synthetic attachment preview"
          className="max-h-[55dvh] w-full object-contain"
        />
      ) : loaded.text !== undefined ? (
        <pre className="overflow-auto rounded-md border border-divider p-3 wrap-anywhere whitespace-pre-wrap">
          {loaded.text}
        </pre>
      ) : (
        <Alert
          title={loaded.failed ? 'Preview could not load' : 'Preview unavailable for this format'}
          variant="info"
        />
      )}
      {error && <Alert title="Download unavailable" variant="warning" />}
      <Button
        onClick={() => {
          const controller = lifetime.current;
          if (!controller) return;
          void downloadSample(read, label, AbortSignal.any([actor.signal, controller.signal]))
            .then((success) => {
              if (!success && !controller.signal.aborted) setError(true);
            })
            .catch(() => {
              if (!controller.signal.aborted) setError(true);
            });
        }}
      >
        Download sample
      </Button>
    </>
  );
};

export const ReceivedRecordPage = () => {
  const { shareId = '', entryId = '' } = useParams();
  const actor = useSharingActor();
  useSharingChanges();
  const record = sharingService.resolveRecord(actor, shareId, entryId);
  const [fileId, setFileId] = React.useState('');
  const file = record?.files.find(({ id }) => id === fileId);
  const previousFile = React.useRef<HTMLElement | null>(null);
  const clearFile = () => setFileId('');
  return (
    <div className="space-y-4">
      <Link className="inline-flex min-h-10 items-center" to="/received">
        Back to Shared with me
      </Link>
      {record ? (
        <>
          <PageHeader
            title={record.snapshot.title}
            description={'From ' + record.sender + ' · ' + expiryLabel(record.expiresAt)}
          />
          <RecordDisclosure
            record={record}
            openFile={(selected) => {
              previousFile.current =
                document.activeElement instanceof HTMLElement ? document.activeElement : null;
              setFileId(selected.id);
            }}
          />
          {actor && (
            <Dialog
              open={Boolean(file)}
              onOpenChange={(open) => {
                if (!open) clearFile();
              }}
            >
              {file && (
                <DialogContent
                  onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    previousFile.current?.focus();
                  }}
                >
                  <FilePreview key={file.id} actor={actor} record={record} file={file} />
                </DialogContent>
              )}
            </Dialog>
          )}
          {fileId && !file && (
            <Alert title="This attachment version is unavailable" variant="warning" />
          )}
        </>
      ) : (
        <>
          <PageHeader title="Shared information unavailable" />
          <Alert title="This information is no longer available" variant="warning">
            Return to Shared with me to see what you can currently access.
          </Alert>
        </>
      )}
    </div>
  );
};
