import { Link, replace, useFetcher, useLocation, type ActionFunctionArgs } from 'react-router';
import { confirmEmailVerification } from '@/api/contracts/contracts';
import { ApiFailure, formFailure, requireAuthentication } from '@/api/transport';
import { RequestError } from '@/app/layout';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/layouts/page-header';
import { accountApi } from './api';

type VerificationResult = {
  sent?: boolean;
  signInRequired?: boolean;
  error?: ReturnType<typeof formFailure>;
};

export const verifyEmail = async ({
  request,
}: ActionFunctionArgs): Promise<VerificationResult | Response> => {
  const fields = await request.formData();
  const intent = fields.get('intent');
  try {
    if (intent === 'send') {
      await requireAuthentication(accountApi.requestVerification(request.signal));
      return { sent: true };
    }
    const input = confirmEmailVerification.safeParse({ token: fields.get('token') });
    if (intent !== 'confirm' || !input.success) {
      return { error: { message: 'Use a valid verification link.', requestId: undefined } };
    }
    await accountApi.confirmVerification(input.data, request.signal);
    return replace('/account/profile');
  } catch (error) {
    if (intent === 'confirm' && error instanceof ApiFailure && error.status === 401) {
      return { signInRequired: true };
    }
    return { error: formFailure(error) };
  }
};

/** The server chooses the address from the session, including when this is used inside a form. */
export const VerifyEmail = () => {
  const verification = useFetcher<typeof verifyEmail>();
  const pending = verification.state !== 'idle';
  const result = pending ? undefined : verification.data;
  return (
    <div className="mt-2 space-y-2 text-sm">
      {result?.error && <RequestError {...result.error} />}
      {result?.sent && (
        <p role="status">
          Check your inbox. Open the link within 10 minutes and confirm your email address.
        </p>
      )}
      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={pending}
        onClick={() =>
          void verification.submit({ intent: 'send' }, { method: 'post', action: '/verify-email' })
        }
      >
        {pending ? 'Sending…' : result?.sent ? 'Send another link' : 'Verify email'}
      </Button>
    </div>
  );
};

export const VerifyEmailPage = () => {
  const { hash } = useLocation();
  const proof = confirmEmailVerification.shape.token.safeParse(
    new URLSearchParams(hash.slice(1)).get('token'),
  );
  const verification = useFetcher<typeof verifyEmail>();
  const pending = verification.state !== 'idle';
  const result = pending ? undefined : verification.data;
  return (
    <section className="mx-auto max-w-md rounded-md border bg-surface px-5 py-6 sm:px-8 sm:py-8">
      <PageHeader title="Verify your email" />
      {proof.success ? (
        <verification.Form method="post" className="space-y-4">
          <input type="hidden" name="intent" value="confirm" />
          <input type="hidden" name="token" value={proof.data} />
          {result?.error && <RequestError {...result.error} />}
          {result?.signInRequired && (
            <p role="alert">
              <Link to="/sign-in" target="_blank" rel="noopener noreferrer">
                Sign in
              </Link>{' '}
              with the account that received this email. Then return to this tab and confirm.
            </p>
          )}
          <Button type="submit" disabled={pending}>
            {pending ? 'Verifying…' : 'Confirm email'}
          </Button>
        </verification.Form>
      ) : (
        <RequestError message="This verification link is invalid. Request a new link from Profile." />
      )}
      <p className="mt-5 text-sm">
        <Link to="/account/profile">Go to Profile</Link>
      </p>
    </section>
  );
};
