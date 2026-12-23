// A website's domain: setting it, verifying it by DNS, and releasing it.
import { useState } from 'react';
import { useFetcher } from 'react-router';
import { Alert } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  type VerificationResult,
  type Website,
  type WebsiteDomain,
} from '@/api/contracts/contracts';
import { CopyField } from '@/components/copy-field';
import { RequestError } from '@/app/layout';
import { StatusBadge } from '@/components/status-badge';
import { EditDialog, formatDate, useFeedback, type Permissions } from './website-shared';
import type { manageWebsite } from './website-page';

/** What each check result means, in the words the page shows. */
const checkMessages: Record<
  VerificationResult,
  { title: string; body: string; variant: 'success' | 'info' | 'warning' | 'danger' }
> = {
  verified: {
    variant: 'success',
    title: 'Domain verified',
    body: 'Production is eligible while this website is active.',
  },
  not_found: {
    variant: 'info',
    title: 'Record not found yet',
    body: 'DNS changes can take from a few minutes to a few hours to appear. Check that the name and value match exactly, then try again.',
  },
  mismatch: {
    variant: 'warning',
    title: 'A different code was found',
    body: 'The record exists but holds another code. Replace its value with the one shown here.',
  },
  lookup_failed: {
    variant: 'warning',
    title: 'Your domain’s DNS didn’t answer',
    body: 'The lookup failed or timed out. Try again in a few minutes.',
  },
  expired: {
    variant: 'warning',
    title: 'This code has expired',
    body: 'Get a new code and update the record with it.',
  },
  code_replaced: {
    variant: 'info',
    title: 'The code changed while checking',
    body: 'A new code was issued or the domain changed. Use the record shown now.',
  },
  claimed_elsewhere: {
    variant: 'danger',
    title: 'Another workspace has verified this domain',
    body: 'If your business controls this domain, contact Nithly support. We’ll ask for fresh proof before moving it, and nothing else moves with it.',
  },
};

const CheckOutcome = ({ result }: { result: VerificationResult }) => {
  const { title, body, variant } = checkMessages[result];
  return (
    <Alert variant={variant} title={title}>
      {body}
    </Alert>
  );
};

type WebsiteFetcher = ReturnType<typeof useFetcher<typeof manageWebsite>>;

/**
 * The release confirmation. Its request belongs to the domain section, which stays on the page:
 * a successful release removes the domain, and with it this dialog.
 */
const ReleaseDialog = ({
  domain,
  open,
  onOpenChange,
  releasing,
}: {
  domain: WebsiteDomain;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  releasing: WebsiteFetcher;
}) => {
  const pending = releasing.state !== 'idle';
  const result = releasing.data;
  const [typed, setTyped] = useState('');

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setTyped('');
        onOpenChange(next);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">Release {domain.hostname}?</AlertDialogTitle>
          <AlertDialogDescription>
            {domain.status === 'verified'
              ? 'Production stops being eligible for this website, and another workspace could then verify this domain. You can set a domain again later and verify it with a new code.'
              : 'Its verification code stops working. You can set a domain again at any time.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <releasing.Form method="post" className="space-y-4">
          {result?.error && <RequestError {...result.error} />}
          <input type="hidden" name="intent" value="release" />
          <input type="hidden" name="domainId" value={domain.id} />
          <Field
            label={
              <>
                Type <span className="font-mono wrap-anywhere">{domain.hostname}</span> to confirm
              </>
            }
            error={result?.fields?.confirmHostname}
          >
            {(control) => (
              <Input
                {...control}
                name="confirmHostname"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={typed}
                readOnly={pending}
                onChange={(event) => setTyped(event.target.value)}
              />
            )}
          </Field>
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <Button
              type="submit"
              variant="destructive"
              disabled={pending || typed.trim().toLowerCase() !== domain.hostname}
            >
              {pending ? 'Releasing…' : 'Release domain'}
            </Button>
          </AlertDialogFooter>
        </releasing.Form>
      </AlertDialogContent>
    </AlertDialog>
  );
};

const releaseReasons = {
  owner_released: 'Released',
  domain_changed: 'Replaced',
  support_recovery: 'Moved by Nithly support',
} as const;

export const DomainPanel = ({
  website,
  permissions,
}: {
  website: Website;
  permissions: Permissions;
}) => {
  const checking = useFetcher<typeof manageWebsite>();
  const renewing = useFetcher<typeof manageWebsite>();
  const [settingDomain, setSettingDomain] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const release = useFetcher<typeof manageWebsite>();
  useFeedback(release, { onDone: () => setReleasing(false), inlineErrors: true });
  const [domain] = website.domains;
  const active = website.status === 'active';
  const checkBusy = checking.state !== 'idle';
  useFeedback(checking);
  useFeedback(renewing);
  const verification = domain?.verification;
  // A fresh result wins; otherwise the last one the server remembers.
  const latest =
    checking.data?.check ?? (domain?.status === 'unverified' ? verification?.lastResult : null);
  // An expired code already has its own notice with the way forward.
  const shownResult = latest === 'expired' && verification?.expired ? null : latest;

  const setDomainButton = permissions.update && active && domain?.status !== 'verified' && (
    <Button size="sm" variant="secondary" onClick={() => setSettingDomain(true)}>
      {domain ? 'Change domain' : 'Set domain'}
    </Button>
  );
  const releaseButton = permissions.lifecycle && domain && (
    <Button size="sm" variant="secondary" onClick={() => setReleasing(true)}>
      {domain.status === 'verified' ? 'Release domain' : 'Remove domain'}
    </Button>
  );

  return (
    <section aria-labelledby="website-domain" className="space-y-3">
      <h2 id="website-domain" className="text-lg font-semibold">
        Domain
      </h2>
      <div className="space-y-5 rounded-md border border-divider bg-surface p-4 sm:p-5">
        {!domain ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              No domain is set. Set the domain this website runs on, then verify it.
            </p>
            {setDomainButton}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="font-medium wrap-anywhere">{domain.hostname}</span>
                <StatusBadge status={domain.status} />
              </div>
              <div className="flex flex-wrap gap-2">
                {setDomainButton}
                {releaseButton}
              </div>
            </div>
            {domain.status === 'verified' && (
              <p className="text-sm text-muted-foreground">
                Verified {domain.verifiedAt ? formatDate(domain.verifiedAt) : ''}. Keep the DNS
                record in place.
              </p>
            )}
            {domain.status === 'unverified' && verification?.expired && (
              <Alert variant="warning" title="This code has expired">
                <p>
                  It expired on {formatDate(verification.expiresAt)}.
                  {permissions.verify && active && ' Get a new code and update your DNS record.'}
                </p>
                {permissions.verify && active && (
                  <renewing.Form method="post" className="mt-3">
                    <input type="hidden" name="intent" value="code" />
                    <Button type="submit" size="sm" disabled={renewing.state !== 'idle'}>
                      {renewing.state !== 'idle' ? 'Getting code…' : 'Get a new code'}
                    </Button>
                  </renewing.Form>
                )}
              </Alert>
            )}
            {domain.status === 'unverified' && verification && !verification.expired && (
              <>
                {verification.record ? (
                  <ol className="space-y-5 text-sm">
                    <li className="space-y-3">
                      <p className="font-medium">1. Add this TXT record at your DNS provider</p>
                      <CopyField label="Name" value={verification.record.name} />
                      <CopyField label="Value" value={verification.record.value} />
                      <p className="text-muted-foreground">
                        If your provider adds your domain to names automatically, enter only the
                        part before {domain.hostname}.
                      </p>
                    </li>
                    <li className="space-y-3">
                      <p className="font-medium">2. Check the record</p>
                      {active ? (
                        <checking.Form method="post" className="flex flex-wrap items-center gap-3">
                          <input type="hidden" name="intent" value="check" />
                          <Button type="submit" size="sm" disabled={checkBusy}>
                            {checkBusy ? 'Checking…' : 'Check now'}
                          </Button>
                          <span className="text-muted-foreground">
                            Code expires {formatDate(verification.expiresAt)}.
                          </span>
                        </checking.Form>
                      ) : (
                        <p className="text-muted-foreground">Restore this website to check it.</p>
                      )}
                    </li>
                  </ol>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Waiting for someone who can verify domains to add its DNS record.
                  </p>
                )}
                {verification.lastCheckedAt && !checking.data?.check && (
                  <p className="text-sm text-muted-foreground">
                    Last checked {formatDate(verification.lastCheckedAt)}.
                  </p>
                )}
              </>
            )}
            <div aria-live="polite">{shownResult && <CheckOutcome result={shownResult} />}</div>
          </>
        )}
        {website.releasedDomains.length > 0 && (
          <div className="border-t border-divider pt-4">
            <h3 className="text-sm font-medium">Previous domains</h3>
            <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
              {website.releasedDomains.map((item) => (
                <li key={item.id} className="wrap-anywhere">
                  {item.hostname} · {releaseReasons[item.reason]} {formatDate(item.releasedAt)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <EditDialog
        open={settingDomain}
        onOpenChange={setSettingDomain}
        title={domain ? 'Change domain' : 'Set domain'}
        description={
          domain
            ? 'The current domain and its code stop being used. The new domain gets a new code.'
            : 'The domain this website runs on. You’ll verify it with a DNS record.'
        }
        intent="domain"
        website={website}
        field="domain"
      />
      {domain && (
        <ReleaseDialog
          domain={domain}
          open={releasing}
          onOpenChange={setReleasing}
          releasing={release}
        />
      )}
    </section>
  );
};
