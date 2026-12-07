import { CircleCheckIcon } from 'lucide-react';
import { authService } from '@/auth/auth-service';
import { useSession } from '@/auth/session';
import { Button } from '@/components/ui/button';
import { AuthScreen } from '../auth/auth-screen';

/**
 * PLACEHOLDER until the app shell (Overview, Vaults, People, Account) is built.
 * It proves the sign-in flows end unlocked, and offers Lock and Sign out.
 */
export const OverviewPage = () => {
  const { session, lock, signOut } = useSession();

  const leave = async () => {
    await authService.signOut();
    signOut();
  };

  return (
    <AuthScreen
      icon={CircleCheckIcon}
      tone="success"
      title="You’re in"
      description={
        session.status === 'unlocked'
          ? `Unlocked as ${session.email}. The app itself, with Overview, Vaults, People and Account, is built next.`
          : undefined
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={lock}>
          Lock
        </Button>
        <Button variant="secondary" onClick={leave}>
          Sign out
        </Button>
      </div>
    </AuthScreen>
  );
};
