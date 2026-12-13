import type { ReactNode } from 'react';
import { useRecordService } from '@/accounts/workspace-provider';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { useConnectedRecords } from '@/records/connected-records';
import {
  canIncludeInPacket,
  recordKey,
  recordLabels,
  recordPath,
  type PacketMember,
  type RecordSummary,
} from '@/records/model';
import { RecordIcon } from '@/records/record-summary';

export const PacketContents = ({
  vaultId,
  members,
  actions,
}: {
  vaultId: string;
  members: readonly PacketMember[];
  actions?: (member: PacketMember, name: string) => ReactNode;
}) => {
  const recordService = useRecordService();
  const { catalog } = useConnectedRecords();
  if (members.length === 0)
    return <p className="text-sm text-muted-foreground">No records selected yet.</p>;

  const availableRecord = (member: PacketMember): RecordSummary | undefined => {
    if (
      member.unavailable ||
      !canIncludeInPacket(vaultId, member.ref) ||
      !recordService.hasRecord(member.ref)
    )
      return;
    return catalog.get(recordKey(member.ref));
  };

  return (
    <ol aria-label="Packet records" className="divide-y divide-divider">
      {members.map((member, index) => {
        const record = availableRecord(member);
        const name = record?.name ?? `unavailable record ${index + 1}`;
        return (
          <li
            key={member.id}
            className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
          >
            {record ? (
              <div className="flex min-w-0 items-center gap-3">
                <RecordIcon kind={record.presentation} />
                <div className="min-w-0">
                  {actions ? (
                    <p className="wrap-anywhere font-medium">{record.name}</p>
                  ) : (
                    <Link className="wrap-anywhere font-medium" to={recordPath(record.ref)}>
                      {record.name}
                    </Link>
                  )}
                  <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    {recordLabels[record.presentation]}
                    {record.draft && <Badge variant="outline">Draft</Badge>}
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <p className="font-medium">Unavailable record</p>
                <p className="text-sm text-muted-foreground">
                  Replace or remove this entry when editing.
                </p>
              </div>
            )}
            {actions?.(member, name)}
          </li>
        );
      })}
    </ol>
  );
};
