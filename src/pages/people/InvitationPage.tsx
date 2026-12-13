import * as React from 'react';
import { MailIcon } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { useSession } from '@/auth/session';
import { useSignOut } from '@/auth/use-sign-out';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { AuthScreen } from '@/pages/auth/auth-screen';
import { sharingService } from '@/sharing/sharing-service';
import { useSharingActor, useSharingChanges } from '@/sharing/use-sharing';

/**
 * A demo invitation link. Anyone holding it sees who sent it; only the account
 * whose verified email was invited can answer it. Signing in, creating an
 * account or unlocking keeps the invitation in memory and returns here.
 * Invitees need no subscription to accept or to read what is shared with them.
 */
export const InvitationPage = () => {
  const { inviteId = '' } = useParams();
  const { session, setInvitationId } = useSession();
  const leave = useSignOut();
  const actor = useSharingActor();
  useSharingChanges();
  const navigate = useNavigate();
  const notify = useToast();
  const landing = sharingService.landing(inviteId);
  const intended = sharingService.isIntendedRecipient(actor, inviteId);
  const available = landing?.status === 'pending' || landing?.status === 'accepted';

  // Remember the invitation through sign-in, registration and unlock.
  const continueTo = (path: string) => {
    setInvitationId(inviteId);
    void navigate(path);
  };

  const respond = (accept: boolean) => {
    const result = sharingService.respond(actor, inviteId, accept);
    setInvitationId(undefined);
    if (!result.ok) {
      notify({ title: 'This invitation is unavailable', variant: 'danger' });
      return;
    }
    notify({ title: accept ? 'Invitation accepted' : 'Invitation declined', variant: 'success' });
    void navigate(accept ? '/people/shared-with-me' : '/overview', { replace: true });
  };

  const switchAccount = async () => {
    await leave();
    setInvitationId(inviteId);
    void navigate('/signin');
  };

  const back = session.status === 'unlocked' ? '/overview' : '/';

  const answer = () => {
    if (session.status === 'signed-out') {
      return (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            Sign in to the account this invitation was sent to, or create a free account with that
            email address. You don’t need a subscription to accept.
          </p>
          <Button onClick={() => continueTo('/signin')}>Sign in to respond</Button>
          <Button variant="secondary" onClick={() => continueTo('/signup')}>
            Create a free account
          </Button>
        </div>
      );
    }

    if (session.status === 'locked') {
      return (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">Unlock your vault to respond.</p>
          <Button onClick={() => continueTo('/unlock')}>Unlock to respond</Button>
        </div>
      );
    }

    if (!intended) {
      // The same message whoever is signed in: it never says who was invited.
      return (
        <div className="flex flex-col gap-3">
          <Alert title="This invitation can’t be used with this account" variant="warning">
            Sign in to the account the invitation was sent to. If you don’t have one yet, create an
            account with the invited email address.
          </Alert>
          <Button variant="secondary" onClick={() => void switchAccount()}>
            Sign out and use another account
          </Button>
        </div>
      );
    }

    if (landing?.status === 'accepted') {
      return (
        <Button asChild>
          <Link to="/people/shared-with-me">Open Shared with me</Link>
        </Button>
      );
    }

    return (
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => respond(true)}>Accept invitation</Button>
        <Button variant="secondary" onClick={() => respond(false)}>
          Decline invitation
        </Button>
      </div>
    );
  };

  return (
    <AuthScreen
      title="Demo invitation"
      icon={MailIcon}
      description={
        available
          ? `${landing.sender} invited you to be a trusted person.`
          : 'This invitation is unavailable.'
      }
      headerAction={
        <Button asChild variant="ghost">
          <Link to={back}>Back</Link>
        </Button>
      }
    >
      {available ? (
        <>
          <p className="text-sm text-muted-foreground">
            This is a synthetic invitation. Accepting connects your account with theirs. You’ll see
            only what they choose to share with you, and they see nothing of yours. Nothing is added
            to your own vaults.
          </p>
          {answer()}
        </>
      ) : (
        <Alert title="Invitation unavailable" variant="warning">
          Ask the sender for a new demo invitation.
        </Alert>
      )}
    </AuthScreen>
  );
};
