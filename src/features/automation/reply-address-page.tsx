// Where the link in a reply address's email leads: confirm or refuse, without signing in.
import { useEffect, useState } from 'react';
import { useFetcher, useLocation, type ActionFunctionArgs } from 'react-router';
import { Button } from '@/components/ui/button';
import {
  answerReplyAddress,
  readReplyAddress,
  type ReplyAddressRequest,
} from '@/api/contracts/contracts';
import { formFailure } from '@/api/transport';
import { RequestError } from '@/app/layout';
import { PageHeader } from '@/layouts/page-header';
import { replyAddressApi } from './api';

const cardClass = 'mx-auto max-w-md rounded-md border bg-surface px-5 py-6 sm:px-8 sm:py-8';
const unavailable = 'This link has expired or was already used.';

type Answered = {
  answer?: 'confirm' | 'decline';
  error?: ReturnType<typeof formFailure>;
};
export const answerReplyRequest = async ({ request }: ActionFunctionArgs): Promise<Answered> => {
  const fields = await request.formData();
  const input = answerReplyAddress.safeParse({
    token: fields.get('token'),
    answer: fields.get('answer'),
  });
  if (!input.success) return { error: { message: unavailable, requestId: undefined } };
  try {
    await replyAddressApi.answer(input.data, request.signal);
    return { answer: input.data.answer };
  } catch (error) {
    return { error: formFailure(error) };
  }
};

type Asked = { request: ReplyAddressRequest } | { error: ReturnType<typeof formFailure> };

const ReplyRequest = ({ token }: { token: string }) => {
  const answering = useFetcher<Answered>();
  const [asked, setAsked] = useState<Asked>();
  useEffect(() => {
    const controller = new AbortController();
    replyAddressApi.read(token, controller.signal).then(
      (request) => {
        if (!controller.signal.aborted) setAsked({ request });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setAsked({ error: formFailure(error) });
      },
    );
    return () => controller.abort();
  }, [token]);

  const { answer, error } = answering.data ?? {};
  if (answer) {
    return (
      <PageHeader
        title={answer === 'confirm' ? 'Address confirmed' : 'Request refused'}
        description={
          answer === 'confirm'
            ? 'Replies can come to this address now. You can close this page.'
            : 'No replies will come to this address. You can close this page.'
        }
      />
    );
  }
  if (!asked) return <p role="status">Loading…</p>;
  if ('error' in asked) {
    return (
      <>
        <PageHeader title="Link unavailable" />
        <RequestError {...asked.error} />
      </>
    );
  }
  const { workspace, email } = asked.request;
  const busy = answering.state !== 'idle';
  return (
    <>
      <PageHeader
        title="Confirm this address"
        description={`${workspace} wants replies to the emails it sends to its own customers to come to ${email}.`}
      />
      {!busy && error && (
        <div className="mb-4">
          <RequestError {...error} />
        </div>
      )}
      <answering.Form method="post" className="flex flex-wrap gap-3">
        <input type="hidden" name="token" value={token} />
        <Button type="submit" name="answer" value="confirm" disabled={busy}>
          {busy ? 'Sending…' : 'Confirm'}
        </Button>
        <Button type="submit" name="answer" value="decline" variant="secondary" disabled={busy}>
          Refuse
        </Button>
      </answering.Form>
      <p className="mt-5 text-sm text-muted-foreground">
        Refuse if you don’t know {workspace}, or don’t want its customers’ replies.
      </p>
    </>
  );
};

export const ReplyAddressPage = () => {
  // The link keeps its proof after the #, so it is never sent to a server in an address.
  const { hash } = useLocation();
  const token = readReplyAddress.shape.token.safeParse(
    new URLSearchParams(hash.slice(1)).get('token'),
  );
  return (
    <section className={cardClass}>
      {token.success ? (
        <ReplyRequest key={token.data} token={token.data} />
      ) : (
        <PageHeader title="Link unavailable" description={unavailable} />
      )}
    </section>
  );
};
