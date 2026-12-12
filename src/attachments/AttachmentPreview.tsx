import * as React from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import type { DocumentRef } from '@/records/model';
import type { AttachmentScope } from './attachment-service';
import { downloadAttachment } from './download-attachment';
import { formatBytes, type Attachment } from './model';

type Preview =
  | { kind: 'image'; url: string }
  | { kind: 'text'; text: string }
  | { kind: 'unsupported' }
  | { kind: 'failed' };

export default function AttachmentPreview({
  scope,
  document,
  attachment,
}: {
  scope: AttachmentScope;
  document: DocumentRef;
  attachment: Attachment | undefined;
}) {
  const [versionId, setVersionId] = React.useState(attachment?.currentVersionId);
  const [loaded, setLoaded] = React.useState<{ id: string; body: Preview }>();
  const [error, setError] = React.useState(false);
  const attachmentId = attachment?.id;
  const version =
    attachmentId && versionId ? scope.readVersion(document, attachmentId, versionId) : undefined;

  React.useEffect(() => {
    if (!version || !attachmentId || scope.signal.aborted) return;
    let active = true;
    let url: string | undefined;
    const release = () => {
      active = false;
      if (url) {
        URL.revokeObjectURL(url);
        url = undefined;
      }
    };
    scope.signal.addEventListener('abort', release, { once: true });
    void import('./fixtures')
      .then(({ samplePreview }) => {
        if (!active || !scope.readVersion(document, attachmentId, version.id)) return;
        const fixture = samplePreview(version.format);
        if (fixture.kind === 'image') {
          url = URL.createObjectURL(fixture.blob);
          setLoaded({ id: version.id, body: { kind: 'image', url } });
        } else setLoaded({ id: version.id, body: fixture });
      })
      .catch(() => {
        if (active) setLoaded({ id: version.id, body: { kind: 'failed' } });
      });
    return () => {
      scope.signal.removeEventListener('abort', release);
      release();
    };
  }, [version, scope, document, attachmentId]);

  const body = loaded?.id === version?.id ? loaded?.body : undefined;

  const download = async () => {
    if (!attachment || !version) return;
    setError(false);
    const success = await downloadAttachment(
      scope,
      document,
      attachment.id,
      version.id,
      attachment.displayName,
    ).catch(() => false);
    if (!scope.signal.aborted && !success) setError(true);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="wrap-anywhere">
          {attachment?.displayName ?? 'Attachment preview'}
        </DialogTitle>
        <DialogDescription>
          Sample preview and download. The selected file’s contents are never loaded.
        </DialogDescription>
      </DialogHeader>
      {attachment && attachment.versions.length > 1 && (
        <Field label="Version history">
          {(control) => (
            <select
              {...control}
              value={versionId ?? ''}
              onChange={(event) => {
                setVersionId(event.target.value);
                setError(false);
              }}
              className="min-h-11 rounded-md border border-input bg-surface px-3"
            >
              {attachment.versions.map((entry) => (
                <option value={entry.id} key={entry.id}>
                  Version {entry.number}
                  {entry.id === attachment.currentVersionId ? ' (current)' : ''} ·{' '}
                  {formatBytes(entry.size)}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {version && (
        <div className="space-y-1 text-sm text-muted-foreground">
          <p>
            Version {version.number} · {formatBytes(version.size)} ·{' '}
            {new Date(version.addedAt).toLocaleDateString()}
          </p>
          <p className="wrap-anywhere">Original filename · {version.originalName}</p>
        </div>
      )}
      {!version ? (
        <Alert title="Attachment unavailable" variant="warning" />
      ) : !body ? (
        <p role="status" className="text-muted-foreground">
          Loading preview…
        </p>
      ) : body.kind === 'unsupported' ? (
        <Alert title="Preview unavailable for this format" variant="info">
          You can download the sample file below.
        </Alert>
      ) : body.kind === 'failed' ? (
        <Alert title="Preview couldn’t load" variant="danger">
          You can try the sample download.
        </Alert>
      ) : body.kind === 'image' ? (
        <img
          src={body.url}
          alt="Synthetic sample document"
          className="mx-auto max-h-[55dvh] max-w-full rounded-md object-contain"
          onError={() => setLoaded({ id: version.id, body: { kind: 'failed' } })}
        />
      ) : (
        <pre className="max-h-80 overflow-auto rounded-md border border-divider bg-surface p-4 text-sm wrap-anywhere whitespace-pre-wrap">
          {body.text}
        </pre>
      )}
      {error && <Alert title="Sample download couldn’t start" variant="danger" />}
      {version && (
        <div className="flex justify-end">
          <Button onClick={() => void download()}>Download sample</Button>
        </div>
      )}
    </>
  );
}
