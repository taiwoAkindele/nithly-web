import { ShareLink } from '@/sharing/share-link';
import { useRecordService } from '@/accounts/workspace-provider';
import * as React from 'react';
import { FolderInputIcon, PencilIcon } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/layouts/page-header';
import { MoveRecordDialog } from '@/pages/vaults/vault-dialogs';
import { useConnectedRecords, useRecordVisit } from '@/records/connected-records';
import {
  displayDate,
  instructionsPath,
  recordKey,
  recordPath,
  type InstructionRecord,
} from '@/records/model';
import { DeleteRecord } from '@/records/record-delete';
import { RecordLinks } from '@/records/record-links';
import { RecordReminders } from '@/records/record-reminders';
import { PinRecord } from '@/records/record-summary';
import InstructionForm from './InstructionForm';

export const NewInstructionPage = () => {
  const navigate = useNavigate();
  return (
    <>
      <PageHeader title="New personal instruction" />
      <div className="max-w-2xl rounded-md border border-divider bg-surface p-4 sm:p-5">
        <InstructionForm
          onSaved={(ref) => void navigate(recordPath(ref), { replace: true })}
          onCancel={() => void navigate(instructionsPath)}
        />
      </div>
    </>
  );
};

const InstructionDetail = ({
  record,
  vaultName,
}: {
  record: InstructionRecord;
  vaultName: string;
}) => {
  const recordService = useRecordService();
  const [editing, setEditing] = React.useState(false);
  const [moving, setMoving] = React.useState(false);
  if (editing) {
    return (
      <>
        <PageHeader title="Edit personal instruction" description={vaultName} />
        <div className="max-w-2xl rounded-md border border-divider bg-surface p-4 sm:p-5">
          <InstructionForm
            record={record}
            onSaved={() => setEditing(false)}
            onCancel={() => setEditing(false)}
          />
        </div>
      </>
    );
  }
  const isDraft = !record.content.trim();
  return (
    <>
      <PageHeader
        title={record.name}
        badge={isDraft && <Badge variant="outline">Draft</Badge>}
        description={`${record.category || 'Personal instruction'} · ${vaultName}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setEditing(true)}>
              <PencilIcon aria-hidden /> Edit
            </Button>
            <PinRecord source={record} />
            <Button variant="secondary" onClick={() => setMoving(true)}>
              <FolderInputIcon aria-hidden /> Move
            </Button>
            <ShareLink id={record.id} />
            <DeleteRecord record={record} returnTo={instructionsPath} />
          </div>
        }
      />
      <div className="grid gap-4">
        <section
          aria-labelledby="instruction-content"
          className="rounded-md border border-divider bg-surface p-4 sm:p-5"
        >
          <h2 id="instruction-content" className="font-semibold">
            Instructions
          </h2>
          <p className="mt-3 wrap-anywhere whitespace-pre-wrap">
            {isDraft ? 'Add practical guidance or wishes when you’re ready.' : record.content}
          </p>
          {(record.reviewOn || !!record.tags?.length) && (
            <dl className="mt-5 flex flex-wrap gap-4 border-t border-divider pt-4">
              {record.reviewOn && (
                <div>
                  <dt className="text-sm text-muted-foreground">Review date</dt>
                  <dd>
                    <time dateTime={record.reviewOn}>{displayDate(record.reviewOn)}</time>
                  </dd>
                </div>
              )}
              {!!record.tags?.length && (
                <div>
                  <dt className="text-sm text-muted-foreground">Tags</dt>
                  <dd className="flex flex-wrap gap-2">
                    {record.tags.map((tag) => (
                      <Badge key={tag} variant="outline">
                        {tag}
                      </Badge>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          )}
        </section>
        <RecordLinks key={recordKey(record)} source={record} />
        <RecordReminders key={`${recordKey(record)}-reminders`} source={record} />
      </div>
      <MoveRecordDialog
        item={record}
        open={moving}
        onOpenChange={setMoving}
        onMove={(vaultId, confirmedSharing) =>
          recordService.moveRecord(record, vaultId, confirmedSharing)
        }
      />
    </>
  );
};

export const InstructionPage = () => {
  const { recordId } = useParams();
  const { data, catalog } = useConnectedRecords();
  const record = data.records.find(
    (entry): entry is InstructionRecord => entry.kind === 'instruction' && entry.id === recordId,
  );
  const summary = record && catalog.get(recordKey(record));
  useRecordVisit('instruction', summary?.ref.id, summary?.ref.vaultId);
  return record && summary ? (
    <InstructionDetail key={record.id} record={record} vaultName={summary.vaultName} />
  ) : (
    <PageHeader
      title="Instruction unavailable"
      description="Choose another record from Personal instructions."
    />
  );
};
