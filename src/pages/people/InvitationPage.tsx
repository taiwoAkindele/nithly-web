import * as React from 'react';
import { MailIcon } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { useSession } from '@/auth/session';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { useToast } from '@/components/ui/toast';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { AuthScreen } from '@/pages/auth/auth-screen';
import { sharingService } from '@/sharing/sharing-service';
import { useSharingActor, useSharingChanges } from '@/sharing/use-sharing';

export const InvitationPage = () => {
  const { inviteId = '' } = useParams();
  const { session, signInDemoRecipient } = useSession();
  const actor = useSharingActor();
  useSharingChanges();
  const navigate = useNavigate();
  const notify = useToast();
  const [error, setError] = React.useState('');
  const landing = sharingService.landing(inviteId);
  const intended = sharingService.isIntendedRecipient(actor, inviteId);
  const available = landing?.status === 'pending' || landing?.status === 'accepted';
  const respond = (accept: boolean) => {
    const result = sharingService.respond(actor, inviteId, accept);
    if (!result.ok) {
      notify({ title: 'This invitation is unavailable', variant: 'danger' });
      return;
    }
    notify({ title: accept ? 'Invitation accepted' : 'Invitation declined', variant: 'success' });
    void navigate('/received', { replace: true });
  };
  return (
    <AuthScreen
      title="Demo invitation"
      icon={MailIcon}
      description={
        available
          ? landing.sender + ' invited you to be a trusted person.'
          : 'This invitation is unavailable.'
      }
      headerAction={
        <Button asChild variant="ghost">
          <Link to={session.status === 'unlocked' && !session.recipientId ? '/people' : '/'}>
            Back
          </Link>
        </Button>
      }
    >
      {available ? (
        <>
          <p className="text-sm text-muted-foreground">
            This is a synthetic invitation. Acceptance establishes a trusted connection. Information
            becomes available only after it is explicitly shared with you.
          </p>
          {intended && landing.status === 'pending' ? (
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => respond(true)}>Accept invitation</Button>
              <Button variant="secondary" onClick={() => respond(false)}>
                Decline invitation
              </Button>
            </div>
          ) : intended && landing.status === 'accepted' ? (
            <Button asChild>
              <Link to="/received">Open Shared with me</Link>
            </Button>
          ) : (
            <>
              {session.status !== 'signed-out' && (
                <p className="text-sm text-muted-foreground">
                  Continuing closes the current demo workspace.
                </p>
              )}
              <form
                className="grid gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  const email = String(new FormData(event.currentTarget).get('email') ?? '');
                  const current = sharingService.demoAccount(email);
                  if (!current) {
                    setError('Enter the email of a sample recipient account.');
                    return;
                  }
                  setError('');
                  signInDemoRecipient(current.id, current.profile);
                }}
              >
                {actor?.id && session.status === 'unlocked' && session.recipientId && (
                  <p className="text-sm text-muted-foreground">
                    This invitation is for a different demo account.
                  </p>
                )}
                <Field label="Demo recipient email" error={error || undefined}>
                  {(input) => (
                    <Input {...input} type="email" name="email" required autoComplete="off" />
                  )}
                </Field>
                <Button type="submit">Sign in as demo recipient</Button>
              </form>
            </>
          )}
        </>
      ) : (
        <Alert title="Invitation unavailable" variant="warning">
          Ask the sender for a new demo invitation.
        </Alert>
      )}
    </AuthScreen>
  );
};
