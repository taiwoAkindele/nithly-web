import * as React from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { formatBytes } from '@/attachments/model';
import { RecordIcon } from '@/records/record-summary';
import { recordLabels } from '@/records/model';
import type { SharedFile, SharedRecord } from './model';

export const receivedPath = (shareId: string, recordId: string) =>
  '/received/' + shareId + '/' + recordId;
export const localDateTime = (time: number) =>
  new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(time);
export const expiryLabel = (time?: number) =>
  time === undefined ? 'No expiry' : 'Access ends ' + localDateTime(time);

export const RecordDisclosure = ({
  record,
  ownerPreview = false,
  openFile,
}: {
  record: SharedRecord;
  ownerPreview?: boolean;
  openFile?: (file: SharedFile) => void;
}) => {
  const [reveal, setReveal] = React.useState<ReadonlySet<string>>(new Set());
  const { snapshot, files, members } = record;
  return (
    <section className="min-w-0 space-y-4 rounded-md border border-divider bg-surface p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <RecordIcon kind={snapshot.kind} />
        <div className="min-w-0">
          <h2 className="wrap-anywhere font-semibold">{snapshot.title}</h2>
          <p className="text-sm text-muted-foreground">
            {recordLabels[snapshot.kind]}
            {snapshot.category && ' · ' + snapshot.category}
          </p>
        </div>
      </div>
      {snapshot.fields.length > 0 && (
        <dl className="grid gap-3">
          {snapshot.fields.map(({ label, value, sensitive }) => {
            const masked = sensitive && ownerPreview && !reveal.has(label);
            return (
              <div key={label}>
                <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
                <dd className="mt-1 wrap-anywhere whitespace-pre-wrap">
                  {masked ? <span aria-label="Value hidden">••••••••</span> : value}
                  {sensitive && ownerPreview && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="ml-2"
                      onClick={() =>
                        setReveal((current) => {
                          const next = new Set(current);
                          if (next.has(label)) next.delete(label);
                          else next.add(label);
                          return next;
                        })
                      }
                    >
                      {masked ? 'Reveal ' : 'Hide '}
                      {label.toLowerCase()}
                    </Button>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      {members.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">Included records</h3>
          <ul className="mt-2 space-y-1">
            {members.map(({ id, title, kind }) => (
              <li key={id} className="wrap-anywhere text-sm">
                {ownerPreview ? (
                  title
                ) : (
                  <Link className="inline-block py-2" to={receivedPath(record.shareId, id)}>
                    {title}
                  </Link>
                )}{' '}
                · {recordLabels[kind]}
              </li>
            ))}
          </ul>
        </div>
      )}
      {files.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">Included attachment versions</h3>
          <ul className="mt-2 divide-y divide-divider rounded-md border border-divider">
            {files.map((file) => (
              <li
                key={file.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
              >
                <span>
                  {file.label} · Version {file.number} · {file.format.toUpperCase()} ·{' '}
                  {formatBytes(file.size)}
                </span>
                {openFile && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openFile(file)}
                    aria-label={'Preview ' + file.label + ', version ' + file.number}
                  >
                    Preview
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
