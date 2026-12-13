import { ShareLink } from '@/sharing/share-link';
import * as React from 'react';
import { PencilIcon } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/layouts/page-header';
import { useConnectedRecords, useRecordVisit } from '@/records/connected-records';
import { packetsPath, recordKey, recordPath, type PacketRecord } from '@/records/model';
import { DeleteRecord } from '@/records/record-delete';
import { RecordReminders } from '@/records/record-reminders';
import { PacketContents } from './PacketContents';
import { PacketForm } from './PacketForm';

export const NewPacketPage = () => {
  const navigate = useNavigate();
  return (
    <>
      <PageHeader
        title="New emergency packet"
        description="This packet is private. Its preview shows only the records you select from this vault."
      />
      <PacketForm
        onSaved={(ref) => void navigate(recordPath(ref), { replace: true })}
        onCancel={() => void navigate(packetsPath)}
      />
    </>
  );
};

const PacketDetail = ({ record, vaultName }: { record: PacketRecord; vaultName: string }) => {
  const [editing, setEditing] = React.useState(false);
  if (editing) {
    return (
      <>
        <PageHeader title="Edit emergency packet" description={vaultName} />
        <PacketForm
          record={record}
          onSaved={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      </>
    );
  }
  return (
    <>
      <PageHeader
        title={record.name}
        description={`Private emergency packet · ${vaultName}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setEditing(true)}>
              <PencilIcon aria-hidden /> Edit
            </Button>
            <ShareLink id={record.id} />
            <DeleteRecord record={record} returnTo={packetsPath} />
          </div>
        }
      />
      <div className="grid gap-4">
        {record.purpose && <p className="wrap-anywhere whitespace-pre-wrap">{record.purpose}</p>}
        <section
          aria-labelledby="packet-preview"
          className="space-y-4 rounded-md border border-divider bg-surface p-4 sm:p-5"
        >
          <h2 id="packet-preview" className="font-semibold">
            Packet preview
          </h2>
          <PacketContents vaultId={record.vaultId} members={record.members} />
        </section>
        <RecordReminders source={record} />
      </div>
    </>
  );
};

export const PacketPage = () => {
  const { recordId } = useParams();
  const { data, catalog } = useConnectedRecords();
  const record = data.records.find(
    (entry): entry is PacketRecord => entry.kind === 'emergency-packet' && entry.id === recordId,
  );
  const summary = record && catalog.get(recordKey(record));
  useRecordVisit('emergency-packet', summary?.ref.id, summary?.ref.vaultId);
  return record && summary ? (
    <PacketDetail key={record.id} record={record} vaultName={summary.vaultName} />
  ) : (
    <PageHeader
      title="Packet unavailable"
      description="Choose another record from Emergency packets."
    />
  );
};
