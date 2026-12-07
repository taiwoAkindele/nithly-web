import type * as React from 'react';
import { authService } from '@/auth/auth-service';
import { useSession } from '@/auth/session';
import { ThemeSwitch } from '@/components/theme-switch';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';
import { useTheme } from '@/hooks/use-theme';
import { PageHeader } from '@/layouts/page-header';
import { sampleProfile, sampleSecurity } from '@/sample/workspace';

/** One setting: what it is and its current state on the left, its control on the right. */
const SettingRow = ({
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
      <div className="flex flex-col">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-muted-foreground">{detail}</span>
      </div>
      {children}
    </div>
  );
};

const SettingsCard = ({ title, children }: { title: string; children: React.ReactNode }) => {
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

export const AccountPage = () => {
  const { session, signOut } = useSession();
  const [theme, setTheme] = useTheme();
  const notify = useToast();
  const email = session.status === 'signed-out' ? '' : session.email;

  // These need the backend or the R0 crypto review; say so instead of doing nothing.
  const notYet = (what: string) => () =>
    notify({
      title: `${what} isn’t available yet`,
      description: 'It comes with the backend.',
      variant: 'info',
    });

  const leave = async () => {
    await authService.signOut();
    signOut();
  };

  return (
    <>
      <PageHeader title="Account" description="Your profile, preferences and security." />
      <div className="flex flex-col gap-4">
        <SettingsCard title="Profile">
          <SettingRow title={sampleProfile.name} detail={`${email} · verified`}>
            <Button variant="secondary" onClick={notYet('Editing your profile')}>
              Edit
            </Button>
          </SettingRow>
        </SettingsCard>

        <SettingsCard title="Preferences">
          <SettingRow title="Theme" detail="Saved on this device.">
            <ThemeSwitch theme={theme} setTheme={setTheme} />
          </SettingRow>
          <SettingRow title="Lock after inactivity" detail="5 minutes">
            <Button variant="secondary" onClick={notYet('Changing the lock time')}>
              Change
            </Button>
          </SettingRow>
        </SettingsCard>

        <SettingsCard title="Security">
          <SettingRow
            title="Master password"
            detail={`Changed ${sampleSecurity.masterPasswordChanged.toLowerCase()}`}
          >
            <Button variant="secondary" onClick={notYet('Changing your master password')}>
              Change
            </Button>
          </SettingRow>
          <SettingRow title="Passkeys" detail={`${sampleSecurity.passkeys} registered`}>
            <Button variant="secondary" onClick={notYet('Managing passkeys')}>
              Manage
            </Button>
          </SettingRow>
          <SettingRow title="Signed-in sessions" detail={`${sampleSecurity.sessions} active`}>
            <Button variant="secondary" onClick={notYet('Reviewing sessions')}>
              Review
            </Button>
          </SettingRow>
          <SettingRow
            title="Recovery kit"
            detail={`Confirmed ${sampleSecurity.recoveryKitConfirmed}`}
          >
            <Button variant="secondary" onClick={notYet('Replacing your recovery kit')}>
              Replace
            </Button>
          </SettingRow>
        </SettingsCard>

        <SettingsCard title="Leave">
          <SettingRow title="Sign out" detail="Locks and signs out on this device.">
            <Button variant="secondary" onClick={leave}>
              Sign out
            </Button>
          </SettingRow>
          <SettingRow title="Close account" detail="Asks you to sign in again first.">
            <Button variant="destructive" onClick={notYet('Closing your account')}>
              Close account
            </Button>
          </SettingRow>
        </SettingsCard>
        <p className="text-sm text-muted-foreground">Sample account details.</p>
      </div>
    </>
  );
};
