import * as React from 'react';
import { ArrowLeftIcon, FolderInputIcon, PencilIcon, Trash2Icon } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SecretField } from '@/components/secret-field';
import { PageHeader } from '@/layouts/page-header';
import { useConnectedRecords, useRecordVisit } from '@/records/connected-records';
import { credentialRef, recordKey, sameRecord } from '@/records/model';
import { RecordLinks } from '@/records/record-links';
import { RecordReminders } from '@/records/record-reminders';
import { PinRecord } from '@/records/record-summary';
import { CLIPBOARD_CLEAR_SECONDS } from '@/vault/clipboard';
import { useVaultData } from '@/vault/vault-data';
import { findingLabels } from '@/vault/password-health';
import { DeleteItemDialog } from './delete-item';
import { ItemDialog } from './item-dialog';
import { itemPath } from './item-list';
import { MoveItemDialog } from './vault-dialogs';
import { BackToVaults, Loading, LoadFailed, VaultNotFound } from './VaultsPages';

const BackToVault = ({ vaultId, vaultName }: { vaultId: string; vaultName: string }) => {
  return (
    <Button asChild variant="ghost" className="mb-4 -ml-3 px-3">
      <Link to={`/vaults/${vaultId}`}>
        <ArrowLeftIcon aria-hidden />
        {vaultName}
      </Link>
    </Button>
  );
};

/**
 * One item. Each value is masked until revealed, and reveal or copy acts on one
 * field only (PRD P-04). Values mask again when you leave this page or lock.
 */
export const ItemPage = () => {
  const { vaultId, itemId } = useParams();
  const navigate = useNavigate();
  const { vaults, items, failed } = useVaultData();
  const { passwordFindings } = useConnectedRecords();
  const [editOpen, setEditOpen] = React.useState(false);
  const [moveOpen, setMoveOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const item = items?.find((candidate) => candidate.id === itemId && candidate.vaultId === vaultId);
  useRecordVisit('credential', item?.id, item?.vaultId);

  if (failed || !vaults || !items) {
    return (
      <>
        <BackToVaults />
        {failed ? <LoadFailed /> : <Loading what="item" />}
      </>
    );
  }

  const vault = vaults.find((candidate) => candidate.id === vaultId);
  if (!vault) return <VaultNotFound />;

  if (!item) {
    return (
      <>
        <BackToVault vaultId={vault.id} vaultName={vault.name} />
        <PageHeader title="Item not found" />
        <Alert title="This item doesn’t exist, or it was deleted" variant="warning">
          Go back to {vault.name} and choose another.
        </Alert>
      </>
    );
  }
  const source = credentialRef(item);
  const findings = passwordFindings.find(({ ref }) => sameRecord(ref, source))?.findings ?? [];

  return (
    <>
      <BackToVault vaultId={vault.id} vaultName={vault.name} />
      <PageHeader
        title={item.name}
        description={`${item.template === 'secure-note' ? 'Secure note · ' : ''}In ${vault.name} · updated ${item.updated.toLocaleLowerCase()}${item.category ? ` · ${item.category}` : ''}`}
        action={
          <div className="flex flex-wrap gap-3">
            <PinRecord source={source} />
            <Button variant="secondary" onClick={() => setEditOpen(true)}>
              <PencilIcon aria-hidden />
              Edit
            </Button>
            <Button variant="secondary" onClick={() => setMoveOpen(true)}>
              <FolderInputIcon aria-hidden />
              Move
            </Button>
            <Button variant="secondary" onClick={() => setDeleteOpen(true)}>
              <Trash2Icon aria-hidden />
              Delete
            </Button>
          </div>
        }
      />

      <div className="flex flex-col gap-4">
        {findings.length > 0 && (
          <Alert
            title={findings.map((finding) => findingLabels[finding]).join(' · ')}
            variant="warning"
          >
            <p>Change the password on the external service, then update the stored value.</p>
            <Button type="button" variant="link" className="mt-2" onClick={() => setEditOpen(true)}>
              Edit credential
            </Button>
          </Alert>
        )}
        {item.template === 'secure-note' && (
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Note content</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {item.noteBody ? (
                <SecretField
                  key={recordKey(source)}
                  label="note content"
                  value={item.noteBody}
                  multiline
                />
              ) : (
                <p className="text-muted-foreground">Add content when you’re ready.</p>
              )}
            </CardContent>
          </Card>
        )}
        {item.template !== 'secure-note' && item.fields.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>{item.kind === 'single' ? 'Value' : 'Fields'}</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="flex flex-col">
                {item.fields.map((field) => (
                  <div
                    key={`${item.vaultId}/${field.id}`}
                    className="flex flex-col gap-1 border-t border-divider py-3 first:border-t-0 first:pt-0 last:pb-0"
                  >
                    <dt
                      className={
                        item.kind === 'single'
                          ? 'font-mono text-sm text-muted-foreground'
                          : 'text-sm text-muted-foreground'
                      }
                    >
                      {field.label}
                    </dt>
                    <dd>
                      <SecretField label={field.label} value={field.value} masked={field.hidden} />
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 text-sm text-muted-foreground">
                Copied values are cleared from the clipboard after {CLIPBOARD_CLEAR_SECONDS}{' '}
                seconds, where the browser allows it.
              </p>
            </CardContent>
          </Card>
        )}

        {item.notes && (
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Notes</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap">{item.notes}</p>
            </CardContent>
          </Card>
        )}

        {item.tags.length > 0 && (
          <section aria-labelledby="item-tags-title" className="flex flex-col gap-3">
            <h2 id="item-tags-title" className="text-xl font-semibold tracking-tight">
              Tags
            </h2>
            <ul className="flex flex-wrap gap-2">
              {item.tags.map((tag) => (
                <li key={tag}>
                  <Badge>{tag}</Badge>
                </li>
              ))}
            </ul>
          </section>
        )}
        <RecordLinks key={recordKey(source)} source={source} />
        <RecordReminders key={`${recordKey(source)}-reminders`} source={source} />
      </div>

      <ItemDialog vaultId={vault.id} item={item} open={editOpen} onOpenChange={setEditOpen} />
      <MoveItemDialog
        item={item}
        open={moveOpen}
        onOpenChange={setMoveOpen}
        onMoved={(moved) => navigate(itemPath(moved), { replace: true })}
      />
      <DeleteItemDialog
        item={item}
        vaultName={vault.name}
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onDeleted={() => navigate(`/vaults/${vault.id}`, { replace: true })}
      />
    </>
  );
};
