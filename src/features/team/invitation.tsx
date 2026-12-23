import {
  Link,
  replace,
  useFetcher,
  useLoaderData,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from 'react-router';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/layouts/page-header';
import { ApiFailure, formFailure } from '@/api/transport';
import { teamApi } from './api';
import { authPath, invitationReference } from './invitation-path';
import { RequestError } from '@/app/layout';

export const loadInvitation = async ({ request, params }: LoaderFunctionArgs) => {
  const reference = invitationReference(params.inviteId);
  if (!reference) {
    throw new Response(null, { status: 404 });
  }
  try {
    const invitation = await teamApi.invitation(reference, request.signal);
    return { reference, invitation };
  } catch (error) {
    if (error instanceof ApiFailure && error.status === 401) {
      throw replace(authPath('/sign-in', reference));
    }
    if (error instanceof ApiFailure && error.status === 404) {
      return { reference, invitation: undefined };
    }
    throw error;
  }
};

export const acceptInvitation = async ({ request, params }: ActionFunctionArgs) => {
  const reference = invitationReference(params.inviteId);
  if (!reference) {
    throw new Response(null, { status: 404 });
  }
  try {
    const organization = await teamApi.acceptInvitation(reference, request.signal);
    return replace(`/organizations/${organization.id}`);
  } catch (error) {
    if (error instanceof ApiFailure && error.status === 401) {
      throw replace(authPath('/sign-in', reference));
    }
    return formFailure(error);
  }
};

export const InvitationPage = () => {
  const { reference, invitation } = useLoaderData<typeof loadInvitation>();
  const join = useFetcher<typeof acceptInvitation>();

  return (
    <section className="mx-auto max-w-md rounded-md border bg-surface px-5 py-6 sm:px-8 sm:py-8">
      {invitation ? (
        <>
          <PageHeader title={`Join ${invitation.organizationName}`} />
          <join.Form method="post" className="space-y-4">
            {join.data && <RequestError {...join.data} />}
            <Button type="submit" disabled={join.state !== 'idle'} className="w-full">
              {join.state === 'idle' ? 'Accept invitation' : 'Joining…'}
            </Button>
          </join.Form>
        </>
      ) : (
        <>
          <PageHeader
            title="Invitation unavailable"
            description="The invitation may have expired, or it may have been sent to another email address."
          />
          <Link to={authPath('/sign-in', reference)}>Sign in with a different email</Link>
        </>
      )}
    </section>
  );
};
