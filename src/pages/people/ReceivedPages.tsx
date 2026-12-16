import * as React from 'react';
import { MailIcon } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { PageHeader } from '@/layouts/page-header';
import { recordLabels } from '@/records/model';
import { PeopleNav } from '@/sharing/people-nav';
import { receivedPath } from '@/sharing/paths';
import { expiryLabel, RecordDisclosure } from '@/sharing/record-disclosure';
import { sharingService } from '@/sharing/sharing-service';
import { useSharingActor, useSharingChanges } from '@/sharing/use-sharing';
import type { Actor, SharedFile, SharedRecord } from '@/sharing/model';
import { downloadSample } from '@/attachments/download-attachment';

const pageSize = 15;
/**
 * Shared with me, inside the same workspace as everything else. What others
 * shared stays separate from this account's own vaults: it is never copied
 * into them.
 */
export const ReceivedPage = () => {
  const actor = useSharingActor();
  useSharingChanges();
  const { records, unavailable } = sharingService.received(actor);
  const incoming = sharingService.incomingInvitations(actor);
  const [shown, setShown] = React.useState(pageSize);
  const [historyShown, setHistoryShown] = React.useState(pageSize);
  return (
    <div>
      <PageHeader
        title="Shared with me"
        description="Open the information and files that people have shared with you. It stays separate from your own vaults."
      />
      <PeopleNav />
      {incoming.length > 0 && (
        <section aria-label="Invitations" className="mb-4 space-y-2">
          {incoming.map((invitation) => (
            <Alert
              key={invitation.id}
              title={`${invitation.sender} invited you to be a trusted person`}
              variant="info"
            >
              <Link
                className="inline-flex min-h-10 items-center gap-2"
                to={`/demo/invitation/${invitation.id}`}
              >
                <MailIcon aria-hidden className="size-4" />
                Review invitation
              </Link>
            </Alert>
          ))}
        </section>
      )}
      {records.length ? (
        <ul className="divide-y divide-divider rounded-md border border-divider bg-surface">
          {records.slice(0, shown).map((record) => (
            <li key={record.id}>
              <Link
                className="group block wrap-anywhere p-4 no-underline hover:bg-hover"
                to={receivedPath(record.shareId, record.id)}
              >
                <p className="font-semibold text-foreground">{record.snapshot.title}</p>
                <p className="text-sm text-muted-foreground group-hover:text-foreground">
                  From {record.sender} · {recordLabels[record.snapshot.kind]} ·{' '}
                  {expiryLabel(record.expiresAt)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-md border border-divider p-4 text-muted-foreground">
          Nothing has been shared with you yet. When someone you accepted an invitation from shares
          information, it appears here.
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
      <Link className="inline-flex min-h-10 items-center" to="/people/shared-with-me">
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
