import { Link, replace, useFetcher, useSearchParams, type ActionFunctionArgs } from 'react-router';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { PageHeader } from '@/layouts/page-header';
import { formFailure, marketingApi } from './api';
import { passwordSignIn } from './contracts';
import { authPath, invitationPath, invitationReference } from './invitation-path';
import { RequestError } from './layout';

export const startSignIn = async ({ request }: ActionFunctionArgs) => {
  const fields = await request.formData();
  const invitation = invitationReference(fields.get('invite'));
  const credentials = passwordSignIn.safeParse({
    email: fields.get('email'),
    password: fields.get('password'),
  });
  if (!credentials.success) {
    return { message: 'Enter your email address and password.' };
  }
  try {
    await marketingApi.signIn(credentials.data, request.signal);
    return replace(invitation ? invitationPath(invitation) : '/organizations');
  } catch (error) {
    return formFailure(error);
  }
};

export const SignInPage = () => {
  const signIn = useFetcher<typeof startSignIn>();
  const [params] = useSearchParams();
  const status = params.get('status');
  const invitation = invitationReference(params.get('invite'));

  return (
    <section className="mx-auto max-w-md rounded-md border bg-surface px-5 py-6 sm:px-8 sm:py-8">
      <PageHeader title="Sign in to Nithly" />
      <signIn.Form method="post" className="space-y-4">
        {invitation && <input type="hidden" name="invite" value={invitation} />}
        {status === 'registered' && (
          <p role="status">Your account is ready. Sign in to continue.</p>
        )}
        {status === 'reset' && (
          <p role="status">Your password was updated. Sign in with your new password.</p>
        )}
        {signIn.data && <RequestError {...signIn.data} />}
        <Field label="Email address">
          {(control) => (
            <Input
              {...control}
              type="email"
              name="email"
              autoComplete="username"
              required
              maxLength={254}
            />
          )}
        </Field>
        <Field label="Password">
          {(control) => (
            <PasswordInput
              {...control}
              name="password"
              autoComplete="current-password"
              required
              maxLength={128}
            />
          )}
        </Field>
        <Link to={authPath('/forgot-password', invitation)} className="inline-block text-sm">
          Forgot password?
        </Link>
        <Button type="submit" disabled={signIn.state !== 'idle'} className="w-full">
          {signIn.state === 'idle' ? 'Sign in' : 'Signing in…'}
        </Button>
      </signIn.Form>
      <p className="mt-5 text-sm text-muted-foreground">
        New to Nithly? <Link to={authPath('/sign-up', invitation)}>Create an account</Link>
      </p>
    </section>
  );
};

export const signOut = async ({ request }: ActionFunctionArgs) => {
  try {
    await marketingApi.signOut(request.signal);
    return replace('/sign-in');
  } catch (error) {
    return formFailure(error);
  }
};

export const AccountActions = ({ email }: { email: string }) => {
  const logout = useFetcher<typeof signOut>();

  return (
    <div className="mb-7 space-y-3">
      <logout.Form method="post" action="/sign-out" className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 text-sm break-all text-muted-foreground">{email}</p>
        <Button type="submit" variant="secondary" size="sm" disabled={logout.state !== 'idle'}>
          {logout.state === 'idle' ? 'Sign out' : 'Signing out…'}
        </Button>
      </logout.Form>
      {logout.data && <RequestError {...logout.data} />}
    </div>
  );
};
