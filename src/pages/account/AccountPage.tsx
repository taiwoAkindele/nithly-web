import { Link } from 'react-router';
import { useAutoLock } from '@/account/auto-lock';
import { authService } from '@/auth/auth-service';
import { useProfile, useSession } from '@/auth/session';
import { ThemeSwitch } from '@/components/theme-switch';
import { Alert } from '@/components/ui/alert';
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

export const AccountPage = () => {
  const profile = useProfile();
  const { signOut } = useSession();
  const [theme, setTheme] = useTheme();
  const { minutes } = useAutoLock();
  const reminderChannel = useReminderChannel();
  const { summary, failed, reload } = useSecuritySummary();

  const leave = async () => {
    await authService.signOut();
    signOut();
  };

  return (
    <>
      <PageHeader title="Account" description="Your profile, preferences and security." />
      <div className="flex flex-col gap-4">
        <SettingsCard title="Profile">
          <SettingRow title={profile.name} detail={`${profile.email} · verified`}>
            <EditProfileDialog onClosed={reload} />
          </SettingRow>
        </SettingsCard>

        <SettingsCard title="Preferences">
          <SettingRow title="Theme" detail="Saved on this device.">
            <ThemeSwitch theme={theme} setTheme={setTheme} />
          </SettingRow>
          <SettingRow
            title="Lock after inactivity"
            detail={`${minutesLabel(minutes)}, on every device`}
          >
            <AutoLockDialog />
          </SettingRow>
          <SettingRow
            title="Reminder notifications"
            detail={reminderChannel === 'email' ? 'In Nithly and by email' : 'In Nithly only'}
          >
            <Button asChild variant="secondary">
              <Link to="/account/reminder-notifications">Manage</Link>
            </Button>
          </SettingRow>
        </SettingsCard>

        {failed && (
          <Alert title="Security settings couldn’t be loaded" variant="danger">
            Check your connection and reload the page.
          </Alert>
        )}

        {summary && (
          <>
            <SettingsCard title="Security">
              <SettingRow
                title="Master password"
                detail={`Changed ${summary.masterPasswordChanged}`}
              >
                <MasterPasswordDialog onClosed={reload} />
              </SettingRow>
              <SettingRow title="Passkeys" detail={`${summary.passkeys.length} registered`}>
                <PasskeysDialog passkeys={summary.passkeys} onClosed={reload} />
              </SettingRow>
              <SettingRow title="Signed-in devices" detail={`${summary.sessions.length} signed in`}>
                <SessionsDialog sessions={summary.sessions} onClosed={reload} />
              </SettingRow>
              <SettingRow
                title="Recovery kit"
                detail={`Confirmed ${summary.recoveryKitConfirmed}. Unlocks your vault if you forget your master password.`}
              >
                <RecoveryKitDialog onClosed={reload} />
              </SettingRow>
              <SettingRow
                title="Recovery codes"
                detail={`${plural(summary.recoveryCodesLeft, 'code')} left. Signs you in if you lose every passkey.`}
              >
                <RecoveryCodesDialog onClosed={reload} />
              </SettingRow>
            </SettingsCard>

            <SettingsCard title="Recent security events">
              <ul className="flex flex-col">
                {summary.events.map((event) => (
                  <li
                    key={event.id}
                    className="flex justify-between gap-4 border-t border-divider py-3 first:border-t-0 first:pt-0 last:pb-0"
                  >
                    <span>{event.label}</span>
                    <span className="whitespace-nowrap text-muted-foreground">{event.when}</span>
                  </li>
                ))}
              </ul>
            </SettingsCard>
          </>
        )}

        <SettingsCard title="Leave">
          <SettingRow title="Sign out" detail="Locks and signs out on this device.">
            <Button variant="secondary" onClick={leave}>
              Sign out
            </Button>
          </SettingRow>
          <SettingRow title="Close account" detail="Deletes your account and every vault in it.">
            <CloseAccountDialog />
          </SettingRow>
        </SettingsCard>
        <p className="text-sm text-muted-foreground">
          Sample account. Changes here are kept only until you refresh.
        </p>
      </div>
    </>
  );
};
