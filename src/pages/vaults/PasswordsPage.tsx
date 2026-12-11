import { KeyRoundIcon, NotebookPenIcon } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/layouts/page-header';
import { useConnectedRecords } from '@/records/connected-records';
import { credentialRef, recordKey, recordPath } from '@/records/model';
import { RecordCollection, SummaryLink } from '@/records/record-summary';
import { CreateCredential } from './item-dialog';
import { ADVISORY_PASSWORD_LENGTH, findingLabels } from '@/vault/password-health';
import type { VaultItem } from '@/vault/item-service';

export const PasswordsPage = () => {
  const { catalog, ready, failed } = useConnectedRecords();
  const navigate = useNavigate();
  const records = [...catalog.values()].filter(({ ref }) => ref.kind === 'credential');
  const onSaved = (item: VaultItem) => {
    void navigate(recordPath(credentialRef(item)));
  };
  return (
    <>
      <PageHeader
        title="Passwords"
        description="Find credentials and secure notes across your vaults."
        action={
          <div className="flex flex-wrap gap-2">
            <CreateCredential
              onSaved={onSaved}
              trigger={
                <Button disabled={!ready}>
                  <KeyRoundIcon aria-hidden /> Add credential
                </Button>
              }
            />
            <CreateCredential
              initialTemplate="secure-note"
              onSaved={onSaved}
              trigger={
                <Button variant="secondary" disabled={!ready}>
                  <NotebookPenIcon aria-hidden /> Add secure note
                </Button>
              }
            />
          </div>
        }
      />
      <Button asChild variant="secondary" className="mb-5">
        <Link to="/passwords/review">Review password health</Link>
      </Button>
      {failed ? (
        <Alert title="Credentials couldn’t load" variant="danger" />
      ) : !ready ? (
        <p role="status">Loading credentials…</p>
      ) : (
        <RecordCollection label="Credentials and secure notes" records={records} />
      )}
    </>
  );
};

export const PasswordReviewPage = () => {
  const { passwordFindings, catalog, ready, failed } = useConnectedRecords();
  return (
    <>
      <Button asChild variant="ghost" className="mb-3">
        <Link to="/passwords">Back to Passwords</Link>
      </Button>
      <PageHeader
        title="Password review"
        description="Review short, predictable, or reused passwords on this device."
      />
      <p className="mb-4 text-sm text-muted-foreground">
        Passwords under {ADVISORY_PASSWORD_LENGTH} characters may merit a review. Generate a
        replacement if useful, change it on the external service, then save it here.
      </p>
      {failed ? (
        <Alert title="Password review couldn’t load" variant="danger" />
      ) : !ready ? (
        <p role="status">Loading password review…</p>
      ) : passwordFindings.length ? (
        <ul
          aria-label="Credentials to review"
          className="divide-y divide-divider rounded-md border border-divider bg-surface"
        >
          {passwordFindings.map(({ ref, findings }) => {
            const record = catalog.get(recordKey(ref));
            if (!record) return null;
            return (
              <li key={recordKey(ref)} className="p-2">
                <SummaryLink record={record} />
                <div className="flex flex-wrap gap-2 px-3 pb-2">
                  {findings.map((finding) => (
                    <Badge key={finding} variant="outline">
                      {findingLabels[finding]}
                    </Badge>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-md border border-divider bg-surface p-4">
          No findings for the password fields checked.
        </p>
      )}
    </>
  );
};
