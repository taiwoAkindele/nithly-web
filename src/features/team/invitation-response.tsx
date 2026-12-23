import { useEffect, useState } from 'react';
import {
  Link,
  replace,
  useFetcher,
  useLocation,
  useParams,
  type ActionFunctionArgs,
} from 'react-router';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { PasswordInput } from '@/components/ui/password-input';
import { ToastProvider } from '@/components/ui/toast';
import { PageHeader } from '@/layouts/page-header';
import { formFailure } from '@/api/transport';
import { teamApi } from './api';
import { AuthErrorToast } from '@/features/identity/auth-error-toast';
import { useLiveValidation, validateNewPassword } from '@/features/identity/auth-validation';
import {
  invitationProof,
  joinInvitedOrganization,
  maxPasswordLength,
  passwordSignIn,
} from '@/api/contracts/contracts';
import { invitationPath, invitationReference } from './invitation-path';
import { RequestError } from '@/app/layout';
import { NewPasswordFields } from '@/features/identity/new-password-fields';
import { identityApi } from '@/features/identity/api';
import {
  AccountAgreementFields,
  accountAgreementsMessage,
  readAccountAgreements,
  validateAccountAgreements,
} from '@/features/identity/agreement-checkbox';
import type { PublishedAgreements } from '@/api/contracts/contracts';

type Preview = Awaited<ReturnType<typeof teamApi.previewInvitationResponse>>;
type PreviewState =
  | { invitation: Preview; agreements: PublishedAgreements['account'] }
  | { error: ReturnType<typeof formFailure> };

const cardClass = 'mx-auto max-w-md rounded-md border bg-surface px-5 py-6 sm:px-8 sm:py-8';
const unavailableMessage = 'This invitation has expired or is no longer available.';

export const respondToInvitation = async ({ params, request }: ActionFunctionArgs) => {
  const invitationId = invitationReference(params.inviteId);
  const fields = await request.formData();
  const proof = invitationProof.safeParse({ token: fields.get('token') });
  if (!invitationId || !proof.success) {
    return { error: { message: unavailableMessage } };
  }
  try {
    if (fields.get('intent') === 'reject') {
      await teamApi.rejectInvitation(invitationId, proof.data, request.signal);
      return { rejected: true };
    }
    const mode = fields.get('mode');
    const agreements = readAccountAgreements(fields);
    if (mode === 'new' && !agreements) {
      return { error: { message: accountAgreementsMessage } };
    }
    const input = joinInvitedOrganization.safeParse({
      ...proof.data,
      mode,
      password: fields.get('password'),
      ...(mode === 'new' && { agreements }),
    });
    if (
      !input.success ||
      (input.data.mode === 'new' && input.data.password !== fields.get('confirmation'))
    ) {
      return { error: { message: 'Check your password and try again.' } };
    }
    const organization = await teamApi.joinInvitedOrganization(
      invitationId,
      input.data,
      request.signal,
    );
    return replace(`/organizations/${organization.id}`);
  } catch (error) {
    return { error: formFailure(error) };
  }
};

const validateExistingPassword = (fields: FormData) => ({
  password: passwordSignIn.shape.password.safeParse(fields.get('password')).success
    ? undefined
    : 'Enter your current password.',
});

const validateNewAccount = (fields: FormData) => ({
  ...validateNewPassword(fields),
  ...validateAccountAgreements(fields),
});

const InvitationPasswordForm = ({
  invitation,
  agreements,
  token,
  response,
  goBack,
}: {
  invitation: Preview;
  agreements: PublishedAgreements['account'];
  token: string;
  response: ReturnType<typeof useFetcher<typeof respondToInvitation>>;
  goBack: () => void;
}) => {
  const { passwordMode } = invitation;
  const isNew = passwordMode === 'new';
  const { errors, formProps } = useLiveValidation(
    isNew ? validateNewAccount : validateExistingPassword,
  );
  const busy = response.state !== 'idle';
  const header = (
    <PageHeader
      title={isNew ? 'Set up your account' : 'Enter your password'}
      description={`Join ${invitation.organizationName} on Nithly.`}
    />
  );
  if (isNew && !agreements) {
    return (
      <>
        {header}
        <RequestError message="New accounts open once Nithly publishes its Terms of Service and Privacy Policy." />
        <Button variant="link" className="mt-5" onClick={goBack}>
          Back to invitation
        </Button>
      </>
    );
  }
  return (
    <>
      {header}
      <response.Form {...formProps} method="post" className="space-y-4">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="mode" value={passwordMode} />
        {isNew ? (
          <>
            <NewPasswordFields
              passwordError={errors.password}
              confirmationError={errors.confirmation}
            />
            {agreements && <AccountAgreementFields agreements={agreements} errors={errors} />}
          </>
        ) : (
          <Field label="Current password" error={errors.password} announceError>
            {(control) => (
              <PasswordInput
                {...control}
                name="password"
                autoComplete="current-password"
                required
                maxLength={maxPasswordLength}
              />
            )}
          </Field>
        )}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? 'Joining…' : 'Join workspace'}
        </Button>
      </response.Form>
      <Button variant="link" className="mt-5" onClick={goBack} disabled={busy}>
        Back to invitation
      </Button>
    </>
  );
};

const InvitationResponse = ({ invitationId, token }: { invitationId: string; token: string }) => {
  const response = useFetcher<typeof respondToInvitation>();
  const [preview, setPreview] = useState<PreviewState>();
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    const load = async () => {
      const invitation = await teamApi.previewInvitationResponse(
        invitationId,
        { token },
        request.signal,
      );
      // Only a new account agrees to the Terms and Privacy Policy.
      const agreements =
        invitation.passwordMode === 'new'
          ? (await identityApi.publishedAgreements(request.signal)).account
          : null;
      return { invitation, agreements };
    };
    void load().then(
      (loaded) => {
        if (!request.signal.aborted) setPreview(loaded);
      },
      (error: unknown) => {
        if (!request.signal.aborted) setPreview({ error: formFailure(error) });
      },
    );
    return () => request.abort();
  }, [invitationId, token]);

  if (response.data?.rejected) {
    return (
      <section className={cardClass}>
        <PageHeader
          title="Invitation rejected"
          description="The workspace owner can send a new invitation if you change your mind."
        />
        <Link to="/sign-in">Go to sign in</Link>
      </section>
    );
  }

  if (!preview) {
    return (
      <section className={cardClass}>
        <p role="status">Loading invitation…</p>
      </section>
    );
  }
  if ('error' in preview) {
    return (
      <section className={cardClass}>
        <PageHeader title="Invitation unavailable" />
        <RequestError {...preview.error} />
        <p className="mt-5 text-sm">
          <Link to={invitationPath(invitationId)}>Continue with sign in</Link>
        </p>
      </section>
    );
  }

  const { invitation, agreements } = preview;
  const busy = response.state !== 'idle';
  return (
    <ToastProvider>
      <AuthErrorToast error={response.data?.error} />
      <section className={cardClass}>
        {accepting ? (
          <InvitationPasswordForm
            invitation={invitation}
            agreements={agreements}
            token={token}
            response={response}
            goBack={() => setAccepting(false)}
          />
        ) : (
          <>
            <PageHeader title={`Join ${invitation.organizationName}`} />
            <response.Form method="post" className="flex flex-wrap gap-3">
              <input type="hidden" name="token" value={token} />
              <Button onClick={() => setAccepting(true)} disabled={busy}>
                Accept invitation
              </Button>
              <Button
                type="submit"
                name="intent"
                value="reject"
                variant="secondary"
                disabled={busy}
              >
                {busy ? 'Rejecting…' : 'Reject invitation'}
              </Button>
            </response.Form>
          </>
        )}
      </section>
    </ToastProvider>
  );
};

export const InvitationResponsePage = () => {
  const invitationId = invitationReference(useParams().inviteId);
  const { hash } = useLocation();
  const token = invitationProof.shape.token.safeParse(
    new URLSearchParams(hash.slice(1)).get('token'),
  );
  if (!invitationId || !token.success) {
    return (
      <section className={cardClass}>
        <PageHeader title="Invitation unavailable" description={unavailableMessage} />
      </section>
    );
  }
  return (
    <InvitationResponse
      key={`${invitationId}:${token.data}`}
      invitationId={invitationId}
      token={token.data}
    />
  );
};
