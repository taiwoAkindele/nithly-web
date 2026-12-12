import * as React from 'react';
import { ArrowLeftIcon, FolderInputIcon, PencilIcon, PlusIcon } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/layouts/page-header';
import { useConnectedRecords, useRecordVisit } from '@/records/connected-records';
import {
  displayDate,
  recordKey,
  recordLabels,
  recordPath,
  type PropertyRecord,
  type PropertyRecordKind,
} from '@/records/model';
import { DeleteRecord } from '@/records/record-delete';
import { RecordDialog } from '@/records/record-form';
import { RecordLinks } from '@/records/record-links';
import { RecordReminders } from '@/records/record-reminders';
import { recordService } from '@/records/record-service';
import { PinRecord, RecordCollection } from '@/records/record-summary';
import { MoveRecordDialog } from '@/pages/vaults/vault-dialogs';

const listCopy = {
  document: {
    title: 'Documents',
    description: 'Keep track of important documents and where the originals are stored.',
  },
  asset: {
    title: 'Assets',
    description: 'Organize the things you own and connect them to useful records.',
  },
};

const RecordListPage = ({ kind }: { kind: PropertyRecordKind }) => {
  const { catalog, ready, failed } = useConnectedRecords();
  const { title, description } = listCopy[kind];
  const navigate = useNavigate();
  const records = [...catalog.values()].filter(({ ref }) => ref.kind === kind);

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        action={
          <RecordDialog
            kind={kind}
            onSaved={(record) => {
              void navigate(recordPath(record));
            }}
            trigger={
              <Button disabled={!ready}>
                <PlusIcon aria-hidden /> Add {kind}
              </Button>
            }
          />
        }
      />
      {failed ? (
        <Alert title={`${title} couldn’t load`} variant="danger" />
      ) : !ready ? (
        <p role="status" className="text-muted-foreground">
          Loading {title.toLowerCase()}…
        </p>
      ) : records.length ? (
        <RecordCollection key={kind} label={title} records={records} />
      ) : (
        <p className="rounded-md border border-divider bg-surface p-5 text-muted-foreground">
          No {title.toLowerCase()} yet.
        </p>
      )}
    </>
  );
};

const RecordPage = ({ kind }: { kind: PropertyRecordKind }) => {
  const { recordId } = useParams();
  const { data, catalog, ready, failed } = useConnectedRecords();
  const [moveOpen, setMoveOpen] = React.useState(false);
  const record = data.records.find(
    (entry): entry is PropertyRecord => entry.kind === kind && entry.id === recordId,
  );
  const summary = record && catalog.get(recordKey(record));
  useRecordVisit(kind, summary?.ref.id, summary?.ref.vaultId);

  const back = (
    <Button asChild variant="ghost" className="mb-4 -ml-3 px-3">
      <Link to={`/${kind}s`}>
        <ArrowLeftIcon aria-hidden /> {listCopy[kind].title}
      </Link>
    </Button>
  );
  if (failed || !ready || !record || !summary) {
    return (
      <>
        {back}
        {failed ? (
          <Alert title="This record couldn’t load" variant="danger" />
        ) : !ready ? (
          <p role="status" className="text-muted-foreground">
            Loading record…
          </p>
        ) : (
          <PageHeader
            title="Record not found"
            description={`Choose another record from ${listCopy[kind].title}.`}
          />
        )}
      </>
    );
  }

  return (
    <>
      {back}
      <PageHeader
        title={record.name}
        description={`${record.category || recordLabels[kind]} · ${summary.vaultName}`}
        action={
          <div className="flex flex-wrap gap-2">
            <PinRecord source={summary.ref} />
            <RecordDialog
              kind={kind}
              record={record}
              trigger={
                <Button variant="secondary">
                  <PencilIcon aria-hidden /> Edit
                </Button>
              }
            />
            <DeleteRecord record={record} returnTo={`/${kind}s`} />
            <Button variant="secondary" onClick={() => setMoveOpen(true)}>
              <FolderInputIcon aria-hidden /> Move
            </Button>
          </div>
        }
      />
      <div className="grid items-start gap-4">
        {(kind === 'document' || record.notes || record.organization || !!record.tags?.length) && (
          <section
            aria-labelledby="record-details"
            className="rounded-md border border-divider bg-surface p-4 sm:p-5"
          >
            <h2 id="record-details" className="font-semibold">
              Details
            </h2>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              {kind === 'document' && (
                <>
                  <div>
                    <dt className="text-sm text-muted-foreground">Physical location</dt>
                    <dd className="mt-1 break-words">{record.location || 'Location not added'}</dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">Expiry date</dt>
                    <dd className="mt-1">
                      {record.expiresOn ? (
                        <time dateTime={record.expiresOn}>{displayDate(record.expiresOn)}</time>
                      ) : (
                        'No expiry date'
                      )}
                    </dd>
                  </div>
                </>
              )}
              {record.notes && (
                <div className="sm:col-span-2">
                  <dt className="text-sm text-muted-foreground">Notes</dt>
                  <dd className="mt-1 break-words whitespace-pre-wrap">{record.notes}</dd>
                </div>
              )}
              {record.organization && (
                <div>
                  <dt className="text-sm text-muted-foreground">
                    {kind === 'document' ? 'Issuer' : 'Provider'}
                  </dt>
                  <dd className="mt-1 break-words">{record.organization}</dd>
                </div>
              )}
              {!!record.tags?.length && (
                <div className="sm:col-span-2">
                  <dt className="text-sm text-muted-foreground">Tags</dt>
                  <dd className="mt-2 flex flex-wrap gap-2">
                    {record.tags.map((tag) => (
                      <Badge key={tag} variant="outline">
                        {tag}
                      </Badge>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </section>
        )}
        <RecordLinks key={recordKey(record)} source={summary.ref} />
        <RecordReminders key={`${recordKey(record)}-reminders`} source={summary.ref} />
      </div>
      <MoveRecordDialog
        item={record}
        open={moveOpen}
        onOpenChange={setMoveOpen}
        onMove={(vaultId) => recordService.moveRecord(summary.ref, vaultId)}
      />
    </>
  );
};

export const DocumentsPage = () => <RecordListPage kind="document" />;
export const DocumentPage = () => <RecordPage kind="document" />;
export const AssetsPage = () => <RecordListPage kind="asset" />;
export const AssetPage = () => <RecordPage kind="asset" />;
