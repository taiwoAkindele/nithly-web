import {
  Link,
  replace,
  useFetcher,
  useLocation,
  useSearchParams,
  type ActionFunctionArgs,
} from 'react-router';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ToastProvider } from '@/components/ui/toast';
import { PageHeader } from '@/layouts/page-header';
import { formFailure } from '@/api/transport';
import { identityApi } from './api';
import { AuthErrorToast } from './auth-error-toast';
import { useLiveValidation, validateAccountEmail, validateNewPassword } from './auth-validation';
import { confirmPasswordReset, requestPasswordReset } from '@/api/contracts/contracts';
import { authPath, invitationReference } from '@/features/team/invitation-path';
import { RequestError } from '@/app/layout';
import { NewPasswordFields } from './new-password-fields';

const cardClass = 'mx-auto max-w-md rounded-md border bg-surface px-5 py-6 sm:px-8 sm:py-8';

export const requestResetLink = async ({ request }: ActionFunctionArgs) => {
  const fields = await request.formData();
  const input = requestPasswordReset.safeParse({
    email: fields.get('email'),
    inviteId: invitationReference(fields.get('invite')),
  });
  if (!input.success) {
    return { error: { message: 'Enter a valid email address.' } };
  }
  try {
    await identityApi.requestPasswordReset(input.data, request.signal);
    return { email: input.data.email };
  } catch (error) {
    return { error: formFailure(error) };
  }
};

export const ForgotPasswordPage = () => {
  const reset = useFetcher<typeof requestResetLink>();
  const [params] = useSearchParams();
  const invite = invitationReference(params.get('invite'));
  const { errors, formProps } = useLiveValidation(validateAccountEmail);
  const email = reset.data?.email;

  if (email) {
    return (
      <section className={cardClass}>
        <PageHeader
          title="Check your email"
          description={
            <>
              If <strong className="break-all">{email}</strong> is linked to a Nithly account, we’ll
              send a password reset link. Open it to set a new password.
            </>
          }
        />
        <p className="text-sm text-muted-foreground">
          The link expires in 10 minutes. If the email hasn’t arrived, check your spam or junk
          folder.
        </p>
        <p className="mt-5 text-sm">
          <Link to={authPath('/sign-in', invite)}>Back to sign in</Link>
        </p>
      </section>
    );
  }

  return (
    <ToastProvider>
      <AuthErrorToast error={reset.data?.error} />
      <section className={cardClass}>
        <PageHeader
          title="Reset your password"
          description="Enter your email address to request a password reset link."
        />
        <reset.Form {...formProps} method="post" className="space-y-4">
          {invite && <input type="hidden" name="invite" value={invite} />}
          <Field label="Email address" error={errors.email} announceError>
            {(control) => (
              <Input
                {...control}
                type="email"
                name="email"
                autoComplete="email"
                maxLength={254}
                required
              />
            )}
          </Field>
          <Button type="submit" disabled={reset.state !== 'idle'} className="w-full">
            {reset.state === 'idle' ? 'Send reset link' : 'Requesting…'}
          </Button>
        </reset.Form>
        <p className="mt-5 text-sm">
          <Link to={authPath('/sign-in', invite)}>Back to sign in</Link>
        </p>
      </section>
    </ToastProvider>
  );
};

export const confirmResetLink = async ({ request }: ActionFunctionArgs) => {
  const fields = await request.formData();
  const input = confirmPasswordReset.safeParse({
    token: fields.get('token'),
    password: fields.get('password'),
  });
  if (!input.success) {
    return { message: 'Use a valid reset link and a password of 15 to 128 characters.' };
  }
  if (input.data.password !== fields.get('confirmation')) {
    return { message: 'The passwords must match.' };
  }
  try {
    const reset = await identityApi.confirmPasswordReset(input.data, request.signal);
    return replace(authPath('/sign-in', reset.inviteId, 'reset'));
  } catch (error) {
    return formFailure(error);
  }
};

export const CompletePasswordResetPage = () => {
  const reset = useFetcher<typeof confirmResetLink>();
  const { errors, formProps } = useLiveValidation(validateNewPassword);
  const { hash } = useLocation();
  const token = confirmPasswordReset.shape.token.safeParse(
    new URLSearchParams(hash.slice(1)).get('token'),
  );

  return (
    <section className={cardClass}>
      <PageHeader title="Set a new password" />
      {token.success ? (
        <ToastProvider>
          <AuthErrorToast error={reset.data} />
          <reset.Form {...formProps} method="post" className="space-y-4">
            <input type="hidden" name="token" value={token.data} />
            <NewPasswordFields
              passwordError={errors.password}
              confirmationError={errors.confirmation}
            />
            <Button type="submit" disabled={reset.state !== 'idle'} className="w-full">
              {reset.state === 'idle' ? 'Update password' : 'Updating password…'}
            </Button>
          </reset.Form>
        </ToastProvider>
      ) : (
        <RequestError message="This reset link is invalid. Request a new link." />
      )}
      <p className="mt-5 text-sm">
        <Link to="/forgot-password">Request a new reset link</Link>
      </p>
    </section>
  );
};
