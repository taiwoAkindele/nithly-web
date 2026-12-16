import * as React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { restorableDestination } from './return-to';
import { useSession, type Session } from './session';

/** Where an unlocked account goes first: an invitation it is answering, the page it was opening, or Home. */
const unlockedHome = (invitationId: string | undefined, returnTo: string | undefined) => {
  if (invitationId) return `/demo/invitation/${encodeURIComponent(invitationId)}`;
  return returnTo ?? '/overview';
};

const homeFor = (session: Session, invitationId?: string, returnTo?: string): string => {
  switch (session.status) {
    case 'signed-out':
      return '/signin';
    case 'locked':
      return session.recoveryCodesLeft === undefined ? '/unlock' : '/signin/new-passkey';
    case 'unlocked':
      return unlockedHome(invitationId, returnTo);
  }
};

/** Leaves for the account's start page. A remembered page is forgotten once it is reached. */
const Redirect = ({ remember }: { remember?: string }) => {
  const { session, invitationId, returnTo, setReturnTo } = useSession();
  const to = homeFor(session, invitationId, returnTo);

  React.useEffect(() => {
    if (remember) setReturnTo(remember);
  }, [remember, setReturnTo]);

  return <Navigate to={to} replace />;
};

/** `/` sends each visitor to the right place for their session. */
export const HomeRedirect = () => <Redirect />;

/**
 * Renders its routes only in one session state; anyone else goes to their own start page.
 * Screens never navigate after changing the session: this redirect does it, so the
 * two can't race. When a locked account reaches a workspace page, that page is kept
 * in memory, with only the allowlisted task references (see return-to.ts), and
 * opened again after unlocking the same account. The page still checks access itself.
 */
export const RequireSession = ({ status }: { status: Session['status'] }) => {
  const { session, returnTo, setReturnTo } = useSession();
  const { pathname, search } = useLocation();
  // The unlocked area only renders after the redirect reached it, so the
  // remembered page has been used (even if that page then redirected again).
  const arrived = session.status === status && status === 'unlocked' && returnTo !== undefined;

  // Forgotten only on arrival: clearing it earlier would send a slow (lazy) route back Home.
  React.useEffect(() => {
    if (arrived) setReturnTo(undefined);
  }, [arrived, setReturnTo]);

  if (session.status === status) return <Outlet />;

  const remember =
    status === 'unlocked' && session.status === 'locked'
      ? restorableDestination(pathname, search)
      : undefined;
  return <Redirect {...(remember ? { remember } : {})} />;
};
