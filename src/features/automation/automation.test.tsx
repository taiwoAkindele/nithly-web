import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rolePermissions, type WorkflowDetail } from '@/api/contracts/contracts';
import { pageMemory } from '@/lib/page-memory';
import {
  automationServer,
  emailAction,
  neverOn,
  replyAddress,
  replyId,
  run,
  runId,
  runsPage,
  sending,
  tagsAction,
  versionsPage,
  workflow,
  workflowId,
  workflowOptions,
  workflowRow,
} from '@/test/automation';
import {
  addresses,
  api,
  formId,
  funke,
  open,
  owner,
  pick,
  sent,
  submissionId,
  type Handler,
} from '@/test/contacts';

beforeEach(() => pageMemory.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const requestId = 'f12c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
const path = `/automation/${workflowId}`;
const member = (...permissions: string[]) => ({
  ...owner,
  role: 'member',
  permissions: [...rolePermissions.member, ...permissions],
});
/** A server that keeps one workflow, as saved and published. */
const keeping = (first: WorkflowDetail, workspace = owner) => {
  let current = first;
  const fetch = automationServer((at, init) => {
    if (!at.startsWith(`~/workflows/${workflowId}`)) return undefined;
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    if (init?.method === 'PATCH') {
      current = {
        ...current,
        revision: current.revision + 1,
        draft: { ...current.draft, actions: body['actions'] as WorkflowDetail['draft']['actions'] },
        unpublishedChanges: current.version !== null,
      };
    }
    if (at.endsWith('/publish')) {
      current = { ...current, status: 'active', version: 1, unpublishedChanges: false };
    }
    if (at.endsWith('/pause')) current = { ...current, status: 'paused' };
    return Response.json(current);
  }, workspace);
  return fetch;
};

describe('the workflows list', () => {
  it('shows what each workflow does and leads to what went wrong', async () => {
    open(
      '/automation',
      automationServer((at) =>
        at === '~/workflows'
          ? Response.json({
              items: [workflowRow({ recentProblems: 3, unpublishedChanges: true })],
              total: 1,
              page: 1,
              pageSize: 20,
            })
          : undefined,
      ),
    );
    const row = within(await screen.findByRole('row', { name: /Order confirmation/ }));
    expect(row.getByText('On')).toBeVisible();
    expect(row.getByText('Unpublished changes')).toBeVisible();
    expect(row.getByText('Confirmation email, add tags')).toBeVisible();
    expect(row.getByText('Response to Order form')).toBeVisible();
    expect(row.getByText('1,204')).toBeVisible();
    expect(row.getByRole('link', { name: '3 failed in 7 days' })).toHaveAttribute(
      'href',
      expect.stringContaining(`${path}?tab=history&status=failed`),
    );
  });

  it('keeps filters in the address, and asks the server to apply them', async () => {
    const fetch = automationServer();
    const { user, router } = open('/automation', fetch);
    await screen.findByRole('row', { name: /Order confirmation/ });
    await pick(user, 'Filter by status', 'Paused');
    await waitFor(() => expect(router.state.location.search).toContain('status=paused'));
    expect(addresses(fetch)).toMatch(/workflows\?.*status=paused/);
  });

  it('creates a workflow once and opens it', async () => {
    const fetch = automationServer((at, init) =>
      at === '~/workflows' && init?.method === 'POST'
        ? Response.json({ id: workflowId }, { status: 201 })
        : undefined,
    );
    const { user, router } = open('/automation', fetch);
    await user.click(await screen.findByRole('button', { name: 'Create workflow' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Create a workflow' }));
    await user.click(dialog.getByRole('button', { name: 'Create workflow' }));
    expect(dialog.getByText('Enter a name.')).toBeVisible();
    await user.type(dialog.getByLabelText('Name'), 'Order confirmation');
    await user.click(dialog.getByRole('button', { name: 'Create workflow' }));
    await waitFor(() => expect(router.state.location.pathname).toContain(path));
    expect(sent(fetch, '/workflows')).toEqual([
      expect.objectContaining({
        name: 'Order confirmation',
        trigger: { type: 'form.response_accepted', formId },
        actions: [expect.objectContaining({ type: 'email.confirmation' })],
      }),
    ]);
  });

  it('gives people who only look no way to change anything, and others no page at all', async () => {
    const looking = open('/automation', automationServer(undefined, member('automation.read')));
    await looking.user.click(await screen.findByRole('button', { name: /Actions for/ }));
    expect(screen.queryByRole('menuitem', { name: 'Pause' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create workflow' })).not.toBeInTheDocument();
    cleanup();
    const fetch = automationServer(undefined, member());
    open('/automation', fetch);
    expect(await screen.findByText('You can’t see automation in this workspace')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Automation' })).not.toBeInTheDocument();
    expect(addresses(fetch)).not.toMatch(/workflow/);
  });
});

describe('setting a workflow up', () => {
  it('saves the draft, then turns on exactly what was saved', async () => {
    const fetch = keeping(workflow({ ...neverOn, revision: 1 }));
    const { user } = open(path, fetch);
    const subject = await screen.findByLabelText('Subject');
    await user.clear(subject);
    await user.type(subject, 'Got it');
    expect(screen.getByText('Unsaved changes')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Turn on' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Ready to turn on')).toBeVisible();
    expect(sent(fetch, `/workflows/${workflowId}`, 'PATCH')).toEqual([
      {
        revision: 1,
        trigger: { type: 'form.response_accepted', formId },
        actions: [{ ...emailAction, subject: 'Got it' }, tagsAction],
      },
    ]);
    await user.click(screen.getByRole('button', { name: 'Turn on' }));
    const dialog = within(await screen.findByRole('alertdialog'));
    expect(dialog.getByText(/confirmation email from confirmations@mail/)).toBeVisible();
    expect(dialog.getByText('Responses you already have aren’t affected.')).toBeVisible();
    await user.click(dialog.getByRole('button', { name: 'Turn on' }));
    expect(await screen.findByText('On, as shown here')).toBeVisible();
    expect(sent(fetch, `/workflows/${workflowId}/publish`)).toEqual([
      { revision: 2, activate: true },
    ]);
  });

  it('takes a sender name, and shows what each published version said', async () => {
    const fetch = keeping(workflow({ ...neverOn, revision: 1 }));
    const { user } = open(path, fetch);
    await user.type(await screen.findByLabelText('Sender name'), 'Ada from Riverbend');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await screen.findByText('Ready to turn on');
    expect(sent(fetch, `/workflows/${workflowId}`, 'PATCH')).toEqual([
      expect.objectContaining({
        actions: [{ ...emailAction, fromName: 'Ada from Riverbend' }, tagsAction],
      }),
    ]);
    cleanup();

    const settings = open(`${path}?tab=settings`, automationServer());
    const versions = within(await screen.findByRole('region', { name: 'Published versions' }));
    expect(versions.getByText('Current')).toBeVisible();
    await settings.user.click(versions.getByRole('button', { name: 'View version 1' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Version 1' }));
    expect(dialog.getByText('Ada from Riverbend')).toBeVisible();
    expect(dialog.getByText('First words')).toBeVisible();
    expect(dialog.getByText('Wholesale, 1 tag deleted since')).toBeVisible();
  });

  it('pages through versions, and opens the settings of a server that has none to give', async () => {
    const many = automationServer((at, _init, url) =>
      at.endsWith('/versions')
        ? versionsPage(Number(url.searchParams.get('page')) === 1 ? 1 : 2, 12)
        : undefined,
    );
    const { user, router } = open(`${path}?tab=settings`, many);
    await user.click(await screen.findByRole('link', { name: 'Older versions' }));
    await waitFor(() => expect(router.state.location.search).toBe('?tab=settings&versions=2'));
    expect(await screen.findByRole('link', { name: 'Newer versions' })).toBeVisible();
    cleanup();
    open(
      `${path}?tab=settings`,
      automationServer((at) =>
        at.endsWith('/versions')
          ? Response.json({ code: 'not_found', message: 'Not found.', requestId }, { status: 404 })
          : undefined,
      ),
    );
    expect(await screen.findByText('Versions can’t be shown right now')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Rename' })).toBeVisible();
  });

  it('can be turned on while Nithly sends no emails yet, and says so', async () => {
    open(
      path,
      keeping(
        workflow({
          ...neverOn,
          issues: [{ code: 'email_off', blocking: false, actionId: emailAction.id }],
        }),
      ),
    );
    expect(await screen.findByText('Worth knowing')).toBeVisible();
    expect(screen.getByText(/aren’t being sent yet. You can turn this on now/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Turn on' })).toBeEnabled();
  });

  it('says what is in the way, and keeps an active workflow to its form', async () => {
    open(
      path,
      keeping(
        workflow({
          unpublishedChanges: true,
          issues: [
            { code: 'link_in_text', blocking: true, actionId: emailAction.id },
            { code: 'email_paused', blocking: false, actionId: emailAction.id },
            { code: 'something_newer', blocking: false, actionId: null },
          ],
        }),
      ),
    );
    expect(await screen.findByText('Before you can publish changes')).toBeVisible();
    expect(screen.getByText(/Leave web addresses out of the subject/)).toBeVisible();
    expect(screen.getByText('1 thing to fix before publishing')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Publish changes' })).toBeDisabled();
    // A code this dashboard doesn't know still reads as a sentence.
    expect(screen.getByText('This part needs to be set up again.')).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'When someone responds to' })).toBeDisabled();
  });

  it('keeps unsaved work when a save is refused, and asks before leaving it', async () => {
    const fetch = automationServer((at, init) =>
      at === `~/workflows/${workflowId}` && init?.method === 'PATCH'
        ? Response.json(
            {
              code: 'stale_workflow',
              message: 'Someone else changed this workflow. Reload it and try again.',
              requestId,
            },
            { status: 409 },
          )
        : undefined,
    );
    const { user } = open(path, fetch);
    const message = await screen.findByLabelText('Message');
    await user.type(message, ' Bye.');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText(/Someone else changed this workflow/)).toBeVisible();
    expect(message).toHaveValue('Thank you. We will call you today. Bye.');
    await user.click(screen.getByRole('link', { name: '← All workflows' }));
    expect(await screen.findByText('Leave without saving?')).toBeVisible();
  });

  it('previews what the server puts together and sends tests of unsaved words', async () => {
    const fetch = automationServer((at) => {
      if (at === '~/workflow-email/preview') {
        return Response.json({
          from: 'Riverbend Studio <confirmations@mail.example.com>',
          replyTo: null,
          subject: 'We have your order',
          text: 'Thank you.\n\nStop these emails: https://example.com/stop',
        });
      }
      return at === '~/workflow-email/test'
        ? Response.json({ sentTo: 'owner@example.com' })
        : undefined;
    });
    const { user } = open(path, fetch);
    await screen.findByLabelText('Subject');
    await pick(user, 'Replies go to', 'orders@shop.example.com');
    await user.click(screen.getByRole('button', { name: 'Preview' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Email preview' }));
    expect(await dialog.findByText(/Stop these emails/)).toBeVisible();
    expect(dialog.getByText('Nobody: it can’t be replied to')).toBeVisible();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Send me a test' }));
    expect(await screen.findByText('Test sent to owner@example.com.')).toBeVisible();
    const { id: _id, type: _type, ...content } = emailAction;
    void [_id, _type];
    expect(sent(fetch, '/workflow-email/test')).toEqual([{ ...content, replyToId: replyId }]);
    // Looking and testing don't read the page again, or lose what was typed.
    expect(screen.getByText('Unsaved changes')).toBeVisible();
  });

  it('hides tags from people who can’t see contacts, and publishing from those who can’t', async () => {
    open(
      path,
      automationServer(
        (at) =>
          at === '~/workflows/options'
            ? Response.json(workflowOptions({ tags: null }))
            : at === `~/workflows/${workflowId}`
              ? Response.json(workflow({ ...neverOn }))
              : undefined,
        member('automation.read', 'automation.manage'),
      ),
    );
    expect(await screen.findByText(/You need access to contacts to see or choose/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Save draft' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Turn on' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a reply address' })).not.toBeInTheDocument();
  });

  it('pauses after saying that unfinished work stops for good', async () => {
    const fetch = keeping(workflow());
    const { user } = open(path, fetch);
    await user.click(await screen.findByRole('button', { name: /More actions/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'Pause' }));
    const dialog = within(await screen.findByRole('alertdialog'));
    expect(dialog.getByText(/stopped for good/)).toBeVisible();
    await user.click(dialog.getByRole('button', { name: 'Pause workflow' }));
    expect(await screen.findByText('Workflow paused.')).toBeVisible();
    expect(await screen.findByRole('button', { name: 'Turn on' })).toBeEnabled();
  });

  it('leaves a deleted workflow for the list instead of an error', async () => {
    let gone = false;
    const fetch = automationServer((at, init) => {
      if (at !== `~/workflows/${workflowId}`) return undefined;
      if (init?.method === 'DELETE') {
        gone = true;
        return Response.json({ ok: true });
      }
      return gone
        ? Response.json(
            { code: 'not_found', message: 'Workflow not found.', requestId },
            { status: 404 },
          )
        : Response.json(workflow(neverOn));
    });
    const { user, router } = open(path, fetch);
    await user.click(await screen.findByRole('button', { name: /More actions/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    await user.click(await screen.findByRole('button', { name: 'Delete workflow' }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/\/automation$/));
    expect(screen.queryByText('Workflow not found.')).not.toBeInTheDocument();
  });
});

describe('the execution history', () => {
  it('gives each action its own result, with why and when', async () => {
    const { user } = open('/automation?tab=history', automationServer());
    const row = within(await screen.findByRole('row', { name: /Order confirmation/ }));
    expect(row.getByText('Partly done')).toBeVisible();
    expect(row.getByText('Delivered')).toBeVisible();
    expect(row.getByText('Not done')).toBeVisible();
    await user.click(row.getAllByRole('link')[0] as HTMLElement);
    const panel = within(await screen.findByRole('dialog', { name: 'Order confirmation' }));
    expect(panel.getByText(/doesn’t say whether it was read/)).toBeVisible();
    expect(panel.getByText('The contact’s processing is restricted.')).toBeVisible();
    expect(panel.getByRole('link', { name: 'Open the response' })).toHaveAttribute(
      'href',
      expect.stringContaining(`tab=responses&response=${submissionId}`),
    );
  });

  it('narrows the workspace’s history to one workflow and one trigger, and back', async () => {
    const fetch = automationServer((at) =>
      at === '~/workflow-runs/search' ? runsPage([]) : undefined,
    );
    const { user, router } = open('/automation?tab=history', fetch);
    await screen.findByText('Nothing yet. What your workflows do shows here.');
    await pick(user, 'Filter by workflow', 'Order confirmation');
    await waitFor(() => expect(router.state.location.search).toContain(workflowId));
    await pick(user, 'Filter by trigger', 'Response to Order form');
    await waitFor(() =>
      expect(sent(fetch, '/workflow-runs/search').at(-1)).toMatchObject({ workflowId, formId }),
    );
    // It is still the workspace's history, not that workflow's page.
    expect(await screen.findByText('No matching runs')).toBeVisible();
    expect(screen.getByRole('columnheader', { name: 'Workflow' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: /Clear/ }));
    await waitFor(() => expect(router.state.location.search).toBe('?tab=history'));
  });

  it('finds one person by their whole address without putting it in an address', async () => {
    const fetch = automationServer();
    const { user, router } = open('/automation?tab=history&status=failed', fetch);
    const search = await screen.findByRole('searchbox', { name: 'Find an exact email' });
    await user.type(search, 'funke@example.com');
    await waitFor(() =>
      expect(sent(fetch, '/workflow-runs/search').at(-1)).toEqual({
        status: 'failed',
        email: 'funke@example.com',
        page: 1,
        pageSize: 20,
      }),
    );
    expect(addresses(fetch)).not.toContain('funke');
    expect(router.state.location.search).not.toContain('funke');
  });

  it('offers no search by person to someone who can’t read responses', async () => {
    open(
      `/automation?tab=history&run=${runId}`,
      automationServer(
        (at) =>
          at === `~/workflow-runs/${runId}`
            ? Response.json(run({ submissionId: null }))
            : undefined,
        member('automation.read'),
      ),
    );
    const panel = within(await screen.findByRole('dialog', { name: 'Order confirmation' }));
    expect(panel.getByText(/need access to responses/)).toBeVisible();
    expect(panel.queryByRole('link', { name: 'Open the response' })).not.toBeInTheDocument();
    expect(screen.queryByRole('searchbox', { hidden: true })).not.toBeInTheDocument();
  });

  it('shows a contact’s runs on the contact, and all of them from there', async () => {
    const fetch = automationServer((at) =>
      at === '~/workflow-runs/search' ? runsPage([run()], 12) : undefined,
    );
    open(`/contacts/${funke}`, fetch);
    const section = within(await screen.findByRole('region', { name: 'Automation' }));
    expect(section.getByRole('link', { name: 'Order confirmation' })).toBeVisible();
    expect(section.getByRole('link', { name: 'See all 12 runs' })).toHaveAttribute(
      'href',
      expect.stringContaining(`contactId=${funke}`),
    );
    expect(sent(fetch, '/workflow-runs/search')).toEqual([{ contactId: funke, pageSize: 5 }]);
  });
});

describe('email settings', () => {
  it('says where sending stands and adds a reply address', async () => {
    const fetch = automationServer((at, init) =>
      at === '~/workflow-email/reply-addresses' && init?.method === 'POST'
        ? Response.json(replyAddress({ status: 'pending', verifiedAt: null }))
        : undefined,
    );
    const { user } = open('/settings/email', fetch);
    expect(await screen.findByText('12 of 100')).toBeVisible();
    expect(screen.getByText('confirmations@mail.example.com')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Add a reply address' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Add a reply address' }));
    await user.type(dialog.getByLabelText('Email address'), 'nope');
    await user.click(dialog.getByRole('button', { name: 'Add address' }));
    expect(dialog.getByText(/Enter an email address/)).toBeVisible();
    await user.clear(dialog.getByLabelText('Email address'));
    await user.type(dialog.getByLabelText('Email address'), 'Orders@Shop.example.com');
    await user.click(dialog.getByRole('button', { name: 'Add address' }));
    expect(await screen.findByText(/Someone who reads it must confirm/)).toBeVisible();
    expect(sent(fetch, '/workflow-email/reply-addresses')).toEqual([
      { email: 'orders@shop.example.com' },
    ]);
  });

  it('says that sending is turned off for a workspace, and lets others only look', async () => {
    open(
      '/settings/email',
      automationServer(
        (at) =>
          at === '~/workflow-email'
            ? Response.json(sending({ state: 'not_enabled', sender: null }))
            : undefined,
        member('automation.read', 'automation.manage'),
      ),
    );
    expect(await screen.findByText('Turned off')).toBeVisible();
    expect(screen.queryByText(/of 100/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument();
  });
});

describe('a reply address’s link', () => {
  const token = 'a'.repeat(43);
  /** Opened as its email does, outside any workspace. */
  const openLink = async (hash: string, handle?: Handler) => {
    const fetch = api(handle);
    const { user, router } = open('', fetch);
    await router.navigate(`/reply-address#token=${hash}`);
    return { user, fetch };
  };

  it('asks whoever reads the address, and sends the proof only in the body', async () => {
    const { user, fetch } = await openLink(token, (at) => {
      if (at === '/api/v1/reply-address/read') {
        return Response.json({
          workspace: 'Riverbend Studio',
          email: 'orders@shop.example.com',
          expiresAt: '2027-01-03T09:00:00.000Z',
        });
      }
      return at === '/api/v1/reply-address/answer' ? Response.json({ ok: true }) : undefined;
    });
    expect(await screen.findByText(/Riverbend Studio wants replies/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Refuse' }));
    expect(await screen.findByRole('heading', { name: 'Request refused' })).toBeVisible();
    expect(addresses(fetch)).not.toContain(token);
  });

  it('says when a link is no good', async () => {
    await openLink('short');
    expect(await screen.findByRole('heading', { name: 'Link unavailable' })).toBeVisible();
  });
});
