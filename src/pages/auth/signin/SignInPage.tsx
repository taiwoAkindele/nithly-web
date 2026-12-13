import * as React from 'react';
import { FingerprintIcon } from 'lucide-react';
import type { AuthError } from '@/auth/auth-service';
import { loadAuthService } from '@/auth/load-auth-service';
import { usePasskeyPrompt } from '@/auth/passkey-prompt';
import { useSession, type SessionNotice } from '@/auth/session';
import { Alert } from '@/components/ui/alert';
import { AuthScreen } from '../auth-screen';
import { BusyButton, FormError, FormLinks, PrototypeNotice, TextLink } from '../form-parts';

const createAccountLink = <TextLink to="/signup">Create account</TextLink>;

/**
 * Signs in with a passkey chosen in the (simulated) passkey prompt. The account
 * is the one that passkey belongs to.
 */
export const usePasskeySignIn = () => {
  const { signIn } = useSession();
  const requestPasskey = usePasskeyPrompt();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<AuthError>();

  const start = async () => {
    setError(undefined);
    setBusy(true);
    const passkey = await requestPasskey({ purpose: 'Choose a passkey to sign in to Nithly.' });
    if (!passkey.ok) {
      setBusy(false);
      setError(passkey.error === 'unsupported' ? 'passkey_unsupported' : 'passkey_cancelled');
      return;
    }

    const authService = await loadAuthService();
    const result = await authService.signInWithPasskey(passkey.passkeyId);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    signIn(result.value);
  };

  return { busy, error, start };
};

const noticeMessages: Record<SessionNotice, { title: string; detail: string }> = {
  'session-ended': {
    title: 'You were signed out',
    detail: 'This sign-in was ended, for example from another device. Sign in again to continue.',
  },
  'account-closed': {
    title: 'Your account is closed',
    detail: 'You’ve been signed out on every device.',
  },
};

/** Sign in with a passkey. No email or password to type (SEC §04). */
export const SignInPage = () => {
  const { session } = useSession();
  const { busy, error, start } = usePasskeySignIn();
  const notice = session.status === 'signed-out' ? session.notice : undefined;

  return (
    <AuthScreen
      title="Sign in to Nithly"
      description="Use the passkey on this device, or one on your phone."
      headerAction={createAccountLink}
    >
      {notice && (
        <Alert title={noticeMessages[notice].title} variant="info">
          {noticeMessages[notice].detail}
        </Alert>
      )}
      <PrototypeNotice />
      <FormError error={error} />
      <BusyButton busy={busy} busyLabel="Waiting for your device…" onClick={start}>
        <FingerprintIcon aria-hidden />
        Sign in with a passkey
      </BusyButton>
      <FormLinks>
        <TextLink to="/signin/help">Can’t sign in?</TextLink>
      </FormLinks>
    </AuthScreen>
  );
};
