import * as React from 'react';
import { useWorkspace } from '@/accounts/workspace-provider';
import { useRecordService } from '@/accounts/workspace-provider';
import { Trash2Icon } from 'lucide-react';
import { useNavigate } from 'react-router';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { ImpactNotice } from '@/sharing/impact-notice';
import { useConnectedRecords } from './connected-records';
import { packetIncludes, type LifeRecord } from './model';
import { recordErrorMessages } from './record-service';

export const DeleteRecord = ({
  record,
  returnTo,
  attachmentCount = 0,
}: {
  record: LifeRecord;
  returnTo: string;
  attachmentCount?: number;
}) => {
  const { impact: sharingImpact } = useWorkspace();
  const recordService = useRecordService();
  const navigate = useNavigate();
  const notify = useToast();
  const { data } = useConnectedRecords();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const inPacket = data.records.some((entry) => packetIncludes(entry, record));
  const impact = open ? sharingImpact([record]) : { token: '', shares: [] };
  const remove = async (event: React.MouseEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = await recordService.deleteRecord(record, impact.token);
    setBusy(false);
    if (!result.ok) {
      notify({
        title: 'Not deleted',
        description: recordErrorMessages[result.error],
        variant: 'danger',
      });
      return;
    }
    setOpen(false);
    void navigate(returnTo, { replace: true });
  };
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button variant="secondary">
          <Trash2Icon aria-hidden /> Delete
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{record.name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            {record.kind === 'emergency-packet'
              ? 'This removes the packet and its reminders. The selected records stay in the vault.'
              : 'Its links and reminders will be removed. The other linked records will remain in their vault.'}
            {inPacket && ' Its entries in emergency packets will be marked unavailable.'}
            {attachmentCount > 0 &&
              ` This also removes ${attachmentCount} ${attachmentCount === 1 ? 'attachment' : 'attachments'} and all retained versions.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ImpactNotice
          impact={impact}
          message="Deleting this record ends hosted access to its shared snapshots."
        />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Keep record</AlertDialogCancel>
          <AlertDialogAction disabled={busy} onClick={remove}>
            Delete record
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
