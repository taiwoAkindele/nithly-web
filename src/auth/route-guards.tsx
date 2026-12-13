import { Navigate, Outlet } from 'react-router';
import { useSession, type Session } from './session';

const homeFor = (session: Session): string => {
  switch (session.status) {
    case 'signed-out':
      return '/signin';
    case 'locked':
      if (session.recipientId) return '/received/unlock';
      return session.recoveryCodesLeft === undefined ? '/unlock' : '/signin/new-passkey';
    case 'unlocked':
      return session.recipientId ? '/received' : '/overview';
  }
};

/** `/` sends each visitor to the right place for their session. */
export const HomeRedirect = () => {
  const { session } = useSession();
  return <Navigate to={homeFor(session)} replace />;
};

/**
 * Renders its routes only in one session state; anyone else goes to their own start page.
 * Screens never navigate after changing the session: this redirect does it, so the
 * two can't race.
 */
export const RequireSession = ({
  status,
  recipient = false,
}: {
  status: Session['status'];
  recipient?: boolean;
}) => {
  const { session } = useSession();

  if (
    session.status !== status ||
    (session.status !== 'signed-out' && Boolean(session.recipientId) !== recipient)
  ) {
    return <Navigate to={homeFor(session)} replace />;
  }
  return <Outlet />;
};
