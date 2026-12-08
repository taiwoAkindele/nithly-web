import * as React from 'react';
import {
  accountService,
  type AccountResult,
  type SecuritySummary,
} from '@/account/account-service';
import { useAutoLock } from '@/account/auto-lock';
import { authService } from '@/auth/auth-service';
import { useProfile, useSession } from '@/auth/session';
import { ThemeSwitch } from '@/components/theme-switch';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useTheme } from '@/hooks/use-theme';
import { PageHeader } from '@/layouts/page-header';
import { AutoLockDialog, EditProfileDialog, minutesLabel } from './profile-dialogs';
import {
  CloseAccountDialog,
  MasterPasswordDialog,
  PasskeysDialog,
  RecoveryCodesDialog,
  RecoveryKitDialog,
  SessionsDialog,
} from './security-dialogs';

/** One setting: what it is and its current state on the left, its control on the right. */
export const SettingRow = ({
  title,
  detail,
  children,
}: {
  title: string;
  detail: React.ReactNode;
  children: React.ReactNode;
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-divider py-4 first:border-t-0 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-col">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-muted-foreground">{detail}</span>
      </div>
      {children}
    </div>
  );
};

export const SettingsCard = ({ title, children }: { title: string; children: React.ReactNode }) => {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col">{children}</CardContent>
    </Card>
  );
};

/** Loads the security settings, and reloads them after a dialog changes something. */
export const useSecuritySummary = () => {
  const [summary, setSummary] = React.useState<SecuritySummary>();
  const [failed, setFailed] = React.useState(false);

  const apply = React.useCallback((result: AccountResult<SecuritySummary>) => {
    setFailed(!result.ok);
    if (result.ok) setSummary(result.value);
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    void accountService.getSecuritySummary().then((result) => {
      if (!cancelled) apply(result);
    });
    return () => {
      cancelled = true;
    };
  }, [apply]);

  const reload = React.useCallback(() => {
    void accountService.getSecuritySummary().then(apply);
  }, [apply]);

  return { summary, failed, reload };
};

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export const AccountPage = () => {
  const profile = useProfile();
  const { signOut } = useSession();
  const [theme, setTheme] = useTheme();
  const { minutes } = useAutoLock();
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
