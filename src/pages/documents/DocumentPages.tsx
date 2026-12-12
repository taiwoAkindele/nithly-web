import * as React from 'react';
import { FileUpIcon } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { useAttachmentScope } from '@/attachments/use-attachment-scope';
import { useConnectedRecords } from '@/records/connected-records';
import { calendarDate, displayDate, recordKey } from '@/records/model';
import { RecordListPage, RecordPage } from '@/pages/records/RecordPages';

const AttachmentsPanel = React.lazy(async () => ({
  default: (await import('@/attachments/AttachmentsPanel')).AttachmentsPanel,
}));

export const DocumentsPage = () => {
  const scope = useAttachmentScope();
  const { data } = useConnectedRecords();
  const documents = React.useMemo(
    () =>
      new Map(
        data.records.flatMap((record) =>
          record.kind === 'document' ? [[record.id, record] as const] : [],
        ),
      ),
    [data.records],
  );
  const today = calendarDate(new Date());

  return (
    <RecordListPage
      kind="document"
      extraAction={
        <Button asChild variant="secondary">
          <Link to="/documents/from-files">
            <FileUpIcon aria-hidden /> Create from files
          </Link>
        </Button>
      }
      detail={({ ref }, favourite) => {
        const record = documents.get(ref.id);
        if (!record) return;
        const count = scope?.list(record)?.attachments.length ?? 0;
        return [
          count ? `${count} ${count === 1 ? 'attachment' : 'attachments'}` : 'Metadata only',
          record.expiresOn &&
            `${record.expiresOn < today ? 'Expired' : record.expiresOn === today ? 'Expires today' : 'Expires'} ${displayDate(record.expiresOn)}`,
          favourite && 'Favourite',
        ]
          .filter(Boolean)
          .join(' · ');
      }}
    />
  );
};

export const DocumentPage = () => {
  const { recordId } = useParams();
  const scope = useAttachmentScope(recordId);
  return (
    <RecordPage
      kind="document"
      attachmentCount={(record) => scope?.list(record)?.attachments.length ?? 0}
      attachments={(record) =>
        scope && (
          <React.Suspense fallback={<p role="status">Loading attachments…</p>}>
            <AttachmentsPanel key={recordKey(record)} document={record} scope={scope} />
          </React.Suspense>
        )
      }
    />
  );
};
