import * as React from 'react';
import { Link } from 'react-router';
import { useAutoLock } from '@/account/auto-lock';
import { useProfile, useSession, useSignedIn } from '@/auth/session';
import { useSignOut } from '@/auth/use-sign-out';
import { demoPlans } from '@/billing/catalogue';
import { commercialStore } from '@/billing/commercial-store';
import { useCommercialAccount } from '@/billing/use-commercial-account';
import { ThemeSwitch } from '@/components/theme-switch';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/hooks/use-theme';
import { PageHeader } from '@/layouts/page-header';
import { useReminderChannel } from '@/reminders/notification-preferences';
import { AutoLockDialog, EditProfileDialog, minutesLabel } from './profile-dialogs';
import {
  CloseAccountDialog,
  MasterPasswordDialog,
  PasskeysDialog,
  RecoveryCodesDialog,
  RecoveryKitDialog,
  SessionsDialog,
} from './security-dialogs';
import { SettingRow, SettingsCard } from './settings-layout';
import { useSecuritySummary } from './use-security-summary';

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

const LATEST_EVENTS = 10;

/** This account's own synthetic security events. Names no records, codes or people. */
const SecurityActivity = ({
  events,
}: {
  events: readonly { id: string; label: string; when: string }[];
}) => {
  const [showAll, setShowAll] = React.useState(false);
  const shown = showAll ? events : events.slice(0, LATEST_EVENTS);

  return (
    <SettingsCard title="Security activity">
      <ul className="flex flex-col">
        {shown.map((event) => (
          <li
            key={event.id}
            className="flex justify-between gap-4 border-t border-divider py-3 first:border-t-0 first:pt-0"
          >
            <span>{event.label}</span>
            <span className="whitespace-nowrap text-muted-foreground">{event.when}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-divider pt-3">
        {events.length > LATEST_EVENTS && (
          <Button variant="link" className="px-0" onClick={() => setShowAll((current) => !current)}>
            {showAll ? 'Show fewer' : `Show all ${events.length}`}
          </Button>
        )}
        <Link to="/people">Sharing activity is in People</Link>
      </div>
      <p className="pt-2 text-sm text-muted-foreground">Sample activity. Not an audit log.</p>
    </SettingsCard>
  );
};

export const AccountPage = () => {
  const profile = useProfile();
  const { accountId } = useSignedIn();
  useCommercialAccount(accountId);
  const plan = commercialStore.resolve(accountId).plan;
  const { lock } = useSession();
  const leave = useSignOut();
  const [theme, setTheme] = useTheme();
  const { minutes } = useAutoLock();
  const reminderChannel = useReminderChannel();
  const { summary, failed, reload } = useSecuritySummary();

  return (
    <>
      <PageHeader title="Account" description="Your profile, sign-in, vault protection and data." />
      <div className="flex flex-col gap-4">
        <SettingsCard title="Profile">
          <SettingRow title={profile.name} detail={`${profile.email} · verified`}>
            <EditProfileDialog onClosed={reload} />
          </SettingRow>
        </SettingsCard>

        {failed && (
          <Alert title="Security settings couldn’t be loaded" variant="danger">
            Check your connection and reload the page.
          </Alert>
        )}

        {summary && (
          <>
            <SettingsCard title="Sign-in and devices">
              <SettingRow title="Passkeys" detail={`${summary.passkeys.length} registered`}>
                <PasskeysDialog passkeys={summary.passkeys} onClosed={reload} />
              </SettingRow>
              <SettingRow
                title="Recovery codes"
                detail={`${plural(summary.recoveryCodesLeft, 'code')} left. Signs you in if you lose every passkey.`}
              >
                <RecoveryCodesDialog onClosed={reload} />
              </SettingRow>
              <SettingRow title="Signed-in devices" detail={`${summary.sessions.length} signed in`}>
                <SessionsDialog sessions={summary.sessions} onClosed={reload} />
              </SettingRow>
            </SettingsCard>

            <SettingsCard title="Vault protection">
              <SettingRow
                title="Master password"
                detail={`Changed ${summary.masterPasswordChanged}. Unlocks your vault; Nithly never sees it.`}
              >
                <MasterPasswordDialog onClosed={reload} />
              </SettingRow>
              <SettingRow
                title="Recovery kit"
                detail={
                  summary.recoveryKitPending
                    ? 'A new kit is waiting to be confirmed. Your current kit still works.'
                    : `Confirmed ${summary.recoveryKitConfirmed}. Unlocks your vault if you forget your master password.`
                }
              >
                <RecoveryKitDialog onClosed={reload} />
              </SettingRow>
              <SettingRow
                title="Lock after inactivity"
                detail={`${minutesLabel(minutes)}, on every device`}
              >
                <AutoLockDialog />
              </SettingRow>
              <SettingRow
                title="Lock now"
                detail="Closes your vault but keeps you signed in. Unlock with your master password."
              >
                <Button variant="secondary" onClick={lock}>
                  Lock
                </Button>
              </SettingRow>
            </SettingsCard>

            <SecurityActivity events={summary.events} />
          </>
        )}

        <SettingsCard title="Preferences">
          <SettingRow title="Theme" detail="Saved on this device.">
            <ThemeSwitch theme={theme} setTheme={setTheme} />
          </SettingRow>
          <SettingRow
            title="Reminder notifications"
            detail={reminderChannel === 'email' ? 'In Nithly and by email' : 'In Nithly only'}
          >
            <Button asChild variant="secondary">
              <Link to="/account/reminder-notifications">Manage</Link>
            </Button>
          </SettingRow>
          <SettingRow
            title="Security alerts"
            detail="Nithly emails you about new sign-ins and security changes. This demo sends no email."
          >
            <Badge variant="outline">Always on</Badge>
          </SettingRow>
        </SettingsCard>

        <SettingsCard title="Plan and subscription">
          <SettingRow
            title={demoPlans[plan].label}
            detail="Review your owned storage and demo subscription."
          >
            <Button asChild variant="secondary">
              <Link to="/account/plan">Manage plan</Link>
            </Button>
          </SettingRow>
        </SettingsCard>

        <SettingsCard title="Your data">
          <SettingRow
            title="Export"
            detail="A copy of your own vaults. Information shared with you isn’t included."
          >
            <Button asChild variant="secondary">
              <Link to="/account/export">Export</Link>
            </Button>
          </SettingRow>
          <SettingRow title="Sign out" detail="Ends this sign-in on this device.">
            <Button variant="secondary" onClick={leave}>
              Sign out
            </Button>
          </SettingRow>
          <SettingRow
            title="Close account"
            detail="Deletes your account and every vault in it. You can’t undo it."
          >
            <CloseAccountDialog />
          </SettingRow>
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t border-divider pt-3 text-sm">
            <dt className="font-semibold">Lock</dt>
            <dd className="text-muted-foreground">Signed in, vault closed</dd>
            <dt className="font-semibold">Sign out</dt>
            <dd className="text-muted-foreground">This sign-in ends</dd>
            <dt className="font-semibold">Close account</dt>
            <dd className="text-muted-foreground">Account and vaults deleted</dd>
          </dl>
        </SettingsCard>
        <p className="text-sm text-muted-foreground">
          Sample account. Changes here are kept only until you refresh.
        </p>
      </div>
    </>
  );
};
