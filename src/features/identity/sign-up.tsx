import {
  Link,
  replace,
  useFetcher,
  useLoaderData,
  useLocation,
  useSearchParams,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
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
import { confirmRegistrationLink, requestRegistrationLink } from '@/api/contracts/contracts';
import { authPath, invitationReference } from '@/features/team/invitation-path';
import { RequestError } from '@/app/layout';
import { NewPasswordFields } from './new-password-fields';
import {
  AccountAgreementFields,
  accountAgreementsMessage,
  readAccountAgreements,
  validateAccountAgreements,
} from './agreement-checkbox';

const cardClass = 'mx-auto max-w-md rounded-md border bg-surface px-5 py-6 sm:px-8 sm:py-8';

export const requestSignUp = async ({ request }: ActionFunctionArgs) => {
  const fields = await request.formData();
  const input = requestRegistrationLink.safeParse({
    email: fields.get('email'),
    inviteId: invitationReference(fields.get('invite')),
  });
  if (!input.success) {
    return { error: { message: 'Enter a valid email address.', requestId: undefined } };
  }
  try {
    await identityApi.requestRegistrationLink(input.data, request.signal);
    return { email: input.data.email };
  } catch (error) {
    return { error: formFailure(error) };
  }
};

export const SignUpPage = () => {
  const signup = useFetcher<typeof requestSignUp>();
  const { errors, formProps } = useLiveValidation(validateAccountEmail);
  const [params] = useSearchParams();
  const invite = invitationReference(params.get('invite'));
  const email = signup.data?.email;

  if (email) {
    return (
      <section className={cardClass}>
        <PageHeader
          title="Check your email"
          description={
            <>
              We sent an email to <strong className="break-all">{email}</strong>. Open it and follow
              the link to set your password or sign in.
            </>
          }
        />
        <p className="text-sm text-muted-foreground">
          Sign-up links expire in 10 minutes. If the email hasn’t arrived, check your spam or junk
          folder.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 text-sm">
          <Button variant="link" onClick={() => signup.reset()}>
            Use a different email
          </Button>
          <Link to={authPath('/sign-in', invite)}>Back to sign in</Link>
        </div>
      </section>
    );
  }

  return (
    <ToastProvider>
      <AuthErrorToast error={signup.data?.error} />
      <section className={cardClass}>
        <PageHeader
          title="Create a Nithly account"
          description="We’ll email you a link to finish signing up."
        />
        <signup.Form {...formProps} method="post" className="space-y-4">
          {invite && <input type="hidden" name="invite" value={invite} />}
          <Field label="Email address" error={errors.email} announceError>
            {(control) => (
              <Input
                {...control}
                type="email"
                name="email"
                autoComplete="email"
                required
                maxLength={254}
              />
            )}
          </Field>
          <Button type="submit" disabled={signup.state !== 'idle'} className="w-full">
            {signup.state === 'idle' ? 'Send sign-up link' : 'Requesting…'}
          </Button>
        </signup.Form>
        <p className="mt-5 text-sm">
          <Link to={authPath('/sign-in', invite)}>Back to sign in</Link>
        </p>
      </section>
    </ToastProvider>
  );
};

/** The Terms and Privacy Policy a new account agrees to: the server's published versions. */
export const loadSignUpAgreements = async ({ request }: LoaderFunctionArgs) => {
  try {
    const { account } = await identityApi.publishedAgreements(request.signal);
    return { agreements: account };
  } catch (error) {
    return { error: formFailure(error) };
  }
};

export const finishSignUp = async ({ request }: ActionFunctionArgs) => {
  const fields = await request.formData();
  const agreements = readAccountAgreements(fields);
  const input = confirmRegistrationLink.safeParse({
    token: fields.get('token'),
    password: fields.get('password'),
    agreements: agreements ?? undefined,
  });
  if (!agreements) {
    return { message: accountAgreementsMessage };
  }
  if (!input.success) {
    return { message: 'Use a valid sign-up link and a password of 15 to 128 characters.' };
  }
  if (input.data.password !== fields.get('confirmation')) {
    return { message: 'The passwords must match.' };
  }
  try {
    const registration = await identityApi.confirmRegistrationLink(input.data, request.signal);
    return replace(authPath('/sign-in', registration.inviteId, 'registered'));
  } catch (error) {
    return formFailure(error);
  }
};

const validateSignUp = (fields: FormData) => ({
  ...validateNewPassword(fields),
  ...validateAccountAgreements(fields),
});

export const CompleteSignUpPage = () => {
  const loaded = useLoaderData<typeof loadSignUpAgreements>();
  const signup = useFetcher<typeof finishSignUp>();
  const { errors, formProps } = useLiveValidation(validateSignUp);
  const { hash } = useLocation();
  const token = confirmRegistrationLink.shape.token.safeParse(
    new URLSearchParams(hash.slice(1)).get('token'),
  );

  let content;
  if (!token.success) {
    content = <RequestError message="This sign-up link is invalid. Request a new link." />;
  } else if ('error' in loaded) {
    content = <RequestError {...loaded.error} />;
  } else if (!loaded.agreements) {
    content = (
      <RequestError message="Sign-up opens once Nithly publishes its Terms of Service and Privacy Policy." />
    );
  } else {
    const { agreements } = loaded;
    content = (
      <ToastProvider>
        <AuthErrorToast error={signup.data} />
        <signup.Form {...formProps} method="post" className="space-y-4">
          <input type="hidden" name="token" value={token.data} />
          <NewPasswordFields
            passwordError={errors.password}
            confirmationError={errors.confirmation}
          />
          <AccountAgreementFields
            key={`${agreements.termsVersion} ${agreements.privacyVersion}`}
            agreements={agreements}
            errors={errors}
          />
          <Button type="submit" disabled={signup.state !== 'idle'} className="w-full">
            {signup.state === 'idle' ? 'Create account' : 'Creating account…'}
          </Button>
        </signup.Form>
      </ToastProvider>
    );
  }

  return (
    <section className={cardClass}>
      <PageHeader title="Finish signing up" />
      {content}
      <p className="mt-5 text-sm">
        <Link to="/sign-up">Request a new sign-up link</Link>
      </p>
    </section>
  );
};
