import { ArrowLeftIcon } from 'lucide-react';
import { Link } from 'react-router';
import { useAttachmentScope } from '@/attachments/use-attachment-scope';
import UploadQueue from '@/attachments/UploadQueue';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/layouts/page-header';
import { useConnectedRecords } from '@/records/connected-records';

export const DocumentsFromFilesPage = () => {
  const scope = useAttachmentScope();
  const { ready, failed } = useConnectedRecords();
  return (
    <>
      <Button asChild variant="ghost" className="mb-4 -ml-3 px-3">
        <Link to="/documents">
          <ArrowLeftIcon aria-hidden /> Documents
        </Link>
      </Button>
      <PageHeader
        title="Create documents from files"
        description="Each selected file becomes its own document. You can fill in additional information later."
      />
      {failed ? (
        <Alert title="Your vaults couldn’t load" variant="danger" />
      ) : ready && scope ? (
        <UploadQueue scope={scope} mode={{ kind: 'create' }} />
      ) : (
        <p role="status" className="text-muted-foreground">
          Loading your vaults…
        </p>
      )}
    </>
  );
};
