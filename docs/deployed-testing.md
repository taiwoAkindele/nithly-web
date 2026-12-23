# Deployed verification

The browser suite has two modes:

- **Local** (the default). It starts the disposable compose stack from `nithly-server` and resets it.
- **Deployed** (`E2E_TARGET=deployed`). It checks a running deployment, such as synthetic staging or production, from the outside.

This page covers the deployed mode.

## What it does and does not do

It reaches the target only as a user would, through the dashboard and the public forms host. It does not:

- start Docker;
- read, seed or reset a database;
- skip a security control.

Before anything signs in to the browser, it confirms all of the following and stops if any fails:

- the target is ready;
- the dashboard sends its header policy;
- both accounts belong to the synthetic workspace, with the expected roles;
- the workspace has a verified website.

Each run creates one form named `e2e-<run id> Verification form` and sends one response to it. Afterwards it:

- deletes the run's responses, which erases them as a person's request would;
- archives the run's forms;
- signs out.

It leaves records from other runs and everything else in the workspace alone. An interrupted run can leave an archived form behind. That is harmless, and the next run ignores it.

The checks:

- HTTPS and HSTS on both hosts, and the dashboard's header policy;
- the forms host serves no dashboard API and sets no cookies;
- an owner builds, saves and publishes a form;
- the hosted form takes a response without JavaScript, and may be framed only by the verified website;
- the response is counted as a conversion, and the CSV export neutralises formulas;
- the core pages pass axe and their Content Security Policy;
- a member sees forms but no responses or privacy settings;
- signing out ends the session.

## One-time setup per deployment

1. **Create the synthetic accounts and workspace.** Run the server's fixture tool where the API runs, with that deployment's configuration:

   ```sh
   E2E_OWNER_EMAIL=owner@verify.example.test \
   E2E_MEMBER_EMAIL=member@verify.example.test \
   E2E_PASSWORD='<15 to 128 characters, from your secret store>' \
   pnpm support:provision-synthetic            # dry run: shows the plan
   pnpm support:provision-synthetic --apply --confirm <database name>
   ```

   The tool behaves as follows:

   - It accepts only addresses on domains reserved for testing (`.test`, `.example`, `.invalid`, `example.com/.net/.org`), so it cannot create or change a real person's account.
   - It creates:
     - a verified owner and member;
     - the workspace "Nithly verification (synthetic)";
     - the workspace's privacy details (pointing at a reserved `example.test` policy address);
     - the default retention periods;
     - the owner's acceptance of the deployment's published agreements.
   - Running it again changes nothing that already exists.
   - It sends no email and starts no server or workers.
   - It refuses to run if the deployment publishes no agreements.

   It prints the workspace ID, which you need for `E2E_WORKSPACE_ID`.

2. **Add and verify a website, by hand.** Sign in to the dashboard as the synthetic owner and add a website on a domain you control, such as `verify.staging.example.com`.
   Publish the DNS TXT record the dashboard shows, then run the domain check until the domain is verified. The website can then collect production responses. The workspace's collection agreements are already accepted by the fixture tool.

   The run uses the first website in the workspace that can collect production responses. No tool creates or verifies websites automatically, because ownership needs a real DNS record.

## Running it

```sh
E2E_TARGET=deployed \
E2E_BASE_URL=https://app.staging.example.com \
E2E_API_ORIGIN=https://api.staging.example.com \
E2E_FORMS_ORIGIN=https://forms.staging.example.com \
E2E_WORKSPACE_ID=<from the fixture tool> \
E2E_OWNER_EMAIL=owner@verify.example.test \
E2E_MEMBER_EMAIL=member@verify.example.test \
E2E_PASSWORD='<the same password>' \
pnpm exec playwright test
```

The settings:

- **Hosts:** both URLs must use HTTPS, and they must be different host names.
- **Password:** keep `E2E_PASSWORD` in your CI secret store. Do not put it on a shared command line, in a file in the repository, or in a log.
- **Rate limits:** password sign-in is limited per IP address (40 attempts in 5 minutes). One run signs in six times, so back-to-back runs from one address are fine. A loop of runs is not.

## Trying it locally

To try the mode against the server's disposable e2e stack, which has the dashboard on `localhost`, its API on `localhost:3100` and forms on `forms.localhost`:

1. Set `E2E_ALLOW_LOOPBACK_HTTP=1`.
2. Use `http://` URLs whose host names are both loopback names.
3. Build and serve the dashboard with `vite preview` on port 5180, with `VITE_API_ORIGIN=http://localhost:3100` (the stack's `API_ORIGIN`), and set `E2E_API_ORIGIN` to the same value.

Plain HTTP is refused for any other host name, and HSTS is checked only over HTTPS.

## Email flows are checked by hand

The automated run uses password sign-in only. These flows send a code or link by email:

- sign-up;
- password reset;
- invitations;
- response notifications.

A tester checks them on staging, using a mailbox the tester controls. There is no inbox service for automation, and the synthetic accounts cannot receive mail because their domains are reserved.

For each flow, check that:

- the email arrives;
- its code or link works once and then expires;
- the email contains no response content beyond what the notification design allows.
