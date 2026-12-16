import * as React from 'react';
import {
  ChevronRightIcon,
  FingerprintIcon,
  SparklesIcon,
  UsersIcon,
  VaultIcon,
} from 'lucide-react';
import { Link } from 'react-router';
import { directory } from '@/accounts/directory';
import { useAccountService } from '@/account/use-account-service';
import { useSignedIn } from '@/auth/session';
import { useConnectedRecords } from '@/records/connected-records';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';

const steps = [
  {
    to: '/vaults',
    icon: VaultIcon,
    title: 'Add your first records',
    detail: 'Documents, credentials, notes and assets, in your Personal vault.',
  },
  {
    to: '/account',
    icon: FingerprintIcon,
    title: 'Add a second passkey',
    detail: 'So you can still sign in if you lose this device.',
  },
  {
    to: '/people',
    icon: UsersIcon,
    title: 'Invite a trusted person',
    detail: 'They get their own free account. Nothing is shared until you choose it.',
  },
] as const;

/** Shown to a new account until it is hidden or the first record is saved. Nothing here is required. */
export const GettingStarted = () => {
  const { accountId } = useSignedIn();
  const accountService = useAccountService();
  const notify = useToast();
  const offered = React.useSyncExternalStore(
    directory.subscribe,
    () => directory.settings(accountId)?.gettingStarted === 'offered',
  );
  const { catalog, ready } = useConnectedRecords();
  const [busy, setBusy] = React.useState(false);
  const id = React.useId();

  if (!offered || !ready || catalog.size > 0) return null;

  const dismiss = async () => {
    setBusy(true);
    const result = await accountService.dismissGettingStarted();
    setBusy(false);
    if (!result.ok) notify({ title: 'Couldn’t hide this. Try again.', variant: 'danger' });
  };

  return (
    <section aria-labelledby={id} className="min-w-0 rounded-md border border-divider bg-surface">
      <div className="flex items-center gap-2.5 p-4 sm:p-5">
        <SparklesIcon className="size-5 text-link" aria-hidden />
        <h2 id={id} className="font-semibold">
          Get started
        </h2>
        <Button
          variant="secondary"
          size="sm"
          className="ml-auto"
          disabled={busy}
          onClick={() => void dismiss()}
        >
          Hide
        </Button>
      </div>
      <ul className="divide-y divide-divider border-t border-divider">
        {steps.map(({ to, icon: Icon, title, detail }) => (
          <li key={to}>
            <Link
              to={to}
              className="group flex min-h-16 items-start gap-3 rounded-md px-4 py-3 text-foreground no-underline hover:bg-hover sm:px-5"
            >
              <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{title}</span>
                <span className="block text-sm text-muted-foreground group-hover:text-foreground">
                  {detail}
                </span>
              </span>
              <ChevronRightIcon
                className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                aria-hidden
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};
