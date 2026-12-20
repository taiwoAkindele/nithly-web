import { Link, replace, useFetcher, useSearchParams, type ActionFunctionArgs } from 'react-router';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { PageHeader } from '@/layouts/page-header';
import { formFailure, marketingApi } from './api';
import { confirmPasswordCode, requestPasswordCode } from './contracts';
import { authPath, invitationReference } from './invitation-path';
import { RequestError } from './layout';

type Purpose = 'registration' | 'reset';
type CodeResult = {
  email?: string;
  error?: ReturnType<typeof formFailure>;
};

const codeAction =
  (purpose: Purpose) =>
  async ({ request }: ActionFunctionArgs): Promise<Response | CodeResult> => {
    const fields = await request.formData();
    const invitation = invitationReference(fields.get('invite'));
    const intent = fields.get('intent');
    if (intent === 'change') {
      return {};
    }
    const address = requestPasswordCode.safeParse({ email: fields.get('email') });
    if (!address.success) {
      return { error: { message: 'Enter a valid email address.', requestId: undefined } };
    }
    const { email } = address.data;

    if (intent === 'confirm') {
      const input = confirmPasswordCode.safeParse({
        email,
        code: fields.get('code'),
        password: fields.get('password'),
      });
      if (!input.success) {
        return {
          email,
          error: {
            message: 'Enter the 10-digit code and a password of 15 to 128 characters.',
            requestId: undefined,
          },
        };
      }
      if (input.data.password !== fields.get('confirmation')) {
        return { email, error: { message: 'The passwords must match.', requestId: undefined } };
      }
      try {
        await marketingApi.confirmPasswordCode(purpose, input.data, request.signal);
        return replace(
          authPath('/sign-in', invitation, purpose === 'registration' ? 'registered' : 'reset'),
        );
      } catch (error) {
        return { email, error: formFailure(error) };
      }
    }

    try {
      await marketingApi.requestPasswordCode(purpose, address.data, request.signal);
      return { email };
    } catch (error) {
      return { ...(intent === 'resend' && { email }), error: formFailure(error) };
    }
  };

export const registerPassword = codeAction('registration');
export const resetPassword = codeAction('reset');

const PasswordCodePage = ({ purpose }: { purpose: Purpose }) => {
  const form = useFetcher<typeof registerPassword>();
  const [params] = useSearchParams();
  const invitation = invitationReference(params.get('invite'));
  const email = form.data?.email;
  const busy = form.state !== 'idle';
  const registering = purpose === 'registration';

  return (
    <section className="mx-auto max-w-md rounded-md border bg-surface px-5 py-6 sm:px-8 sm:py-8">
      <PageHeader title={registering ? 'Create a Nithly account' : 'Reset your password'} />
      {form.data?.error && <RequestError {...form.data.error} />}
      {email ? (
        <>
          <p role="status" className="my-4 text-sm text-muted-foreground">
            If this address can {registering ? 'create a new account' : 'reset its password'}, we’ll
            send a 10-digit code to <strong className="break-all">{email}</strong>.
          </p>
          <form.Form method="post" className="space-y-4">
            {invitation && <input type="hidden" name="invite" value={invitation} />}
            <input type="hidden" name="email" value={email} />
            <Field label="Email code">
              {(control) => (
                <Input
                  {...control}
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{10}"
                  maxLength={10}
                  required
                />
              )}
            </Field>
            <Field label="New password" hint="Use at least 15 characters.">
              {(control) => (
                <PasswordInput
                  {...control}
                  name="password"
                  autoComplete="new-password"
                  minLength={15}
                  maxLength={128}
                  required
                />
              )}
            </Field>
            <Field label="Confirm password">
              {(control) => (
                <PasswordInput
                  {...control}
                  name="confirmation"
                  autoComplete="new-password"
                  minLength={15}
                  maxLength={128}
                  required
                />
              )}
            </Field>
            <Button type="submit" name="intent" value="confirm" disabled={busy} className="w-full">
              {registering ? 'Verify and create account' : 'Update password'}
            </Button>
          </form.Form>
          <form.Form method="post" className="mt-4 flex flex-wrap gap-4">
            <input type="hidden" name="email" value={email} />
            <Button type="submit" name="intent" value="resend" variant="link" disabled={busy}>
              Resend code
            </Button>
            <Button type="submit" name="intent" value="change" variant="link" disabled={busy}>
              Use a different email
            </Button>
          </form.Form>
        </>
      ) : (
        <form.Form method="post" className="mt-4 space-y-4">
          <Field label="Email address">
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
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? 'Requesting…' : 'Send email code'}
          </Button>
        </form.Form>
      )}
      <p className="mt-5 text-sm">
        <Link to={authPath('/sign-in', invitation)}>Back to sign in</Link>
      </p>
    </section>
  );
};

export const SignUpPage = () => <PasswordCodePage purpose="registration" />;
export const ForgotPasswordPage = () => <PasswordCodePage purpose="reset" />;
