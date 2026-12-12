import { ArrowLeftIcon, SettingsIcon } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { AuthScreen } from '../auth/auth-screen';
import { TextLink } from '../auth/form-parts';
import { SettingRow } from './settings-layout';
import { useSecuritySummary } from './use-security-summary';
import { PasskeysDialog, SessionsDialog } from './security-dialogs';

/**
 * The account settings a signed-in but locked account may use (PRD §03): the
 * ones that touch sign-in, not the vault. Everything else needs unlocking.
 */
export const LockedAccountPage = () => {
  const { summary, failed, reload } = useSecuritySummary();

  return (
    <AuthScreen
      icon={SettingsIcon}
      title="Account settings"
      description="While your vault is locked you can manage how you sign in."
      headerAction={<TextLink to="/unlock">Unlock</TextLink>}
    >
      {failed && (
        <Alert title="Settings couldn’t be loaded" variant="danger">
          Check your connection and try again.
        </Alert>
      )}
      {summary && (
        <div className="flex flex-col">
          <SettingRow title="Passkeys" detail={`${summary.passkeys.length} registered`}>
            <PasskeysDialog passkeys={summary.passkeys} onClosed={reload} />
          </SettingRow>
          <SettingRow title="Signed-in devices" detail={`${summary.sessions.length} signed in`}>
            <SessionsDialog sessions={summary.sessions} onClosed={reload} />
          </SettingRow>
        </div>
      )}
      <Alert title="Unlock for everything else" variant="info">
        Your profile, master password, recovery kit and recovery codes need your vault unlocked.
      </Alert>
      <TextLink to="/unlock">
        <ArrowLeftIcon aria-hidden />
        Back to unlock
      </TextLink>
    </AuthScreen>
  );
};
