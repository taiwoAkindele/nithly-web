import * as React from 'react';
import { ArrowLeftIcon, DownloadIcon } from 'lucide-react';
import { Link } from 'react-router';
import { buildExportManifest, type ExportManifest } from '@/account/export-manifest';
import { useAccountService } from '@/account/use-account-service';
import { useWorkspace } from '@/accounts/workspace-provider';
import { useAttachmentScope } from '@/attachments/use-attachment-scope';
import { useSession } from '@/auth/session';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/layouts/page-header';
import { useConnectedRecords } from '@/records/connected-records';
import { useToday } from '@/reminders/use-maintenance';
import { useVaultData } from '@/vault/vault-data';
import { SettingsCard } from './settings-layout';

/** How long the demo pretends preparation takes, so Cancel can be tried. */
const PREPARE_MS = 600;

let failNext = false;
/** For tests and the demo: the next preparation fails. */
export const failNextExport = (fail: boolean) => {
  failNext = fail;
};

type Step =
  | { name: 'select' }
  | { name: 'review' }
  | { name: 'preparing' }
  | { name: 'complete'; manifest: ExportManifest }
  | { name: 'failed' };

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<boolean>((resolve) => {
    if (signal.aborted) return resolve(false);
    const timer = setTimeout(() => resolve(true), ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve(false);
      },
      { once: true },
    );
  });

const downloadManifest = (manifest: ExportManifest) => {
  const json = JSON.stringify(manifest, null, 2);
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'nithly-demo-export-manifest.json';
  link.click();
  URL.revokeObjectURL(url);
};

const backLink = (
  <Button asChild variant="secondary" className="self-start">
    <Link to="/account">
      <ArrowLeftIcon aria-hidden /> Back to Account
    </Link>
  </Button>
);

/**
 * Export this account's own vaults (Step 3F B14). The demo prepares a
 * manifest of counts only; the real, encrypted format is under security review.
 * Locking, signing out or leaving the page stops preparation.
 */
export const ExportPage = () => {
  const { vaults, items } = useVaultData();
  const { data, ready } = useConnectedRecords();
  const attachments = useAttachmentScope('export');
  const { getUnlockedSignal } = useSession();
  const accountService = useAccountService();
  const { accountId } = useWorkspace();
  const notify = useToast();
  const today = useToday();
  const [step, setStep] = React.useState<Step>({ name: 'select' });
  const [chosen, setChosen] = React.useState<ReadonlySet<string>>();
  const [includeAttachments, setIncludeAttachments] = React.useState(true);
  const running = React.useRef<AbortController | null>(null);
  const headingRef = React.useRef<HTMLHeadingElement>(null);

  // Leaving the page cancels a preparation in progress.
  React.useEffect(() => () => running.current?.abort(), []);
  React.useEffect(() => {
    headingRef.current?.focus();
  }, [step.name]);

  if (!vaults || !items || !ready) {
    return (
      <>
        <PageHeader title="Export your data" description="Loading your vaults…" />
        {backLink}
      </>
    );
  }

  const selected = chosen ?? new Set(vaults.map((vault) => vault.id));
  const toggle = (id: string, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    setChosen(next);
  };

  const prepare = async () => {
    const unlocked = getUnlockedSignal();
    if (!unlocked || unlocked.aborted) return;
    const controller = new AbortController();
    running.current = controller;
    const signal = AbortSignal.any([unlocked, controller.signal]);
    setStep({ name: 'preparing' });

    const finished = await wait(PREPARE_MS, signal);
    if (!finished || signal.aborted) return;
    running.current = null;

    if (failNext) {
      failNext = false;
      setStep({ name: 'failed' });
      return;
    }
    const noted = await accountService.noteExportPrepared();
    if (signal.aborted) return;
    if (!noted.ok) {
      setStep({ name: 'failed' });
      return;
    }
    const manifest = buildExportManifest(
      {
        vaults,
        items,
        records: data.records,
        attachmentsOf: (record) =>
          record.kind === 'document'
            ? (attachments?.list({ id: record.id, vaultId: record.vaultId, kind: 'document' })
                ?.attachments.length ?? 0)
            : 0,
      },
      selected,
      includeAttachments,
      today,
    );
    setStep({ name: 'complete', manifest });
  };

  const cancel = () => {
    running.current?.abort();
    running.current = null;
    setStep({ name: 'review' });
    notify({ title: 'Export cancelled', variant: 'info' });
  };

  const heading = (text: string) => (
    <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold outline-none">
      {text}
    </h2>
  );

  return (
    <>
      <PageHeader
        title="Export your data"
        description="A copy of what’s in your own vaults, for your records."
      />
      <div key={accountId} className="flex max-w-2xl flex-col gap-4">
        <Alert title="Demo export" variant="info">
          Exports will be encrypted. The format is under security review. This demo file is not
          encrypted and contains no record contents: only how many records of each type you have.
        </Alert>

        {step.name === 'select' && (
          <SettingsCard title="1. Choose what to include">
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                setStep({ name: 'review' });
              }}
            >
              <fieldset className="flex flex-col gap-1">
                <legend className="mb-1 font-semibold">Your vaults</legend>
                {vaults.map((vault) => (
                  <label key={vault.id} className="flex min-h-9 items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-primary"
                      checked={selected.has(vault.id)}
                      onChange={(event) => toggle(vault.id, event.target.checked)}
                    />
                    <span className="wrap-anywhere">{vault.name}</span>
                  </label>
                ))}
              </fieldset>
              <label className="flex min-h-9 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 shrink-0 accent-primary"
                  checked={includeAttachments}
                  onChange={(event) => setIncludeAttachments(event.target.checked)}
                />
                Include attachments
              </label>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={selected.size === 0}>
                  Review
                </Button>
                {backLink}
              </div>
              {selected.size === 0 && (
                <p className="text-sm text-muted-foreground">Choose at least one vault.</p>
              )}
            </form>
          </SettingsCard>
        )}

        {step.name === 'review' && (
          <section aria-labelledby="export-review" className="flex flex-col gap-4">
            <div id="export-review">{heading('2. Review your export')}</div>
            <SettingsCard title="Included">
              <ul className="list-disc space-y-1 pl-5">
                <li>
                  {selected.size} of {vaults.length} {vaults.length === 1 ? 'vault' : 'vaults'}:
                  credentials, notes, documents, assets, instructions and emergency packets
                </li>
                {includeAttachments && <li>Attachments</li>}
              </ul>
            </SettingsCard>
            <SettingsCard title="Not included">
              <ul className="list-disc space-y-1 pl-5">
                <li>Information others shared with you. It stays theirs.</li>
                <li>Security activity</li>
                <li>Your recovery kit, recovery codes and passkeys</li>
              </ul>
            </SettingsCard>
            <Alert title="Keep exports safe" variant="warning">
              Anyone who has an export file can read what’s in it. Store it somewhere private and
              delete it when you no longer need it.
            </Alert>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void prepare()}>Prepare export</Button>
              <Button variant="secondary" onClick={() => setStep({ name: 'select' })}>
                Back
              </Button>
            </div>
          </section>
        )}

        {step.name === 'preparing' && (
          <section aria-labelledby="export-preparing" className="flex flex-col gap-4">
            <div id="export-preparing">{heading('3. Preparing your export…')}</div>
            <p role="status">Preparing. This can take a moment.</p>
            <Button variant="secondary" className="self-start" onClick={cancel}>
              Cancel
            </Button>
          </section>
        )}

        {step.name === 'complete' && (
          <section aria-labelledby="export-complete" className="flex flex-col gap-4">
            <div id="export-complete">{heading('Your export is ready')}</div>
            <p role="status">
              The demo file lists how many records of each type are in each chosen vault. It can’t
              be restored.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  downloadManifest(step.manifest);
                  notify({ title: 'Export downloaded', variant: 'success' });
                }}
              >
                <DownloadIcon aria-hidden /> Download demo file
              </Button>
              {backLink}
            </div>
          </section>
        )}

        {step.name === 'failed' && (
          <section aria-labelledby="export-failed" className="flex flex-col gap-4">
            <div id="export-failed">{heading('The export couldn’t be prepared')}</div>
            <Alert title="Nothing was exported" variant="danger">
              Check your connection and try again.
            </Alert>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void prepare()}>Retry</Button>
              {backLink}
            </div>
          </section>
        )}
      </div>
    </>
  );
};
