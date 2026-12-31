# Automation

A workflow does something by itself when someone sends a form. In this release it can do two things: add tags to the contact, and email the person a confirmation.

## The Automation page

**Automation** in the side menu, for people with automation access. Two tabs:

- **Workflows:** search, status and trigger filters, and for each its trigger, what it does, its status, how often it ran in 180 days, how many of those failed lately, and when it last ran.
- **Execution history:** every run of every workflow. Filters cover workflow, trigger, status, action and dates, and an exact email address for people who may read responses.

Filters are kept in the address, except an email address, which never appears there.

## Making a workflow

1. **Create workflow** asks for a name and a form.
2. **Setup** has the trigger, the form that starts it, and the actions: add tags, a confirmation email, or both. **Save draft** keeps the work.
3. The page lists what is missing. Each point says what to do.
4. **Preview** shows the email as it will be sent. **Send me a test** sends it to your own address, never to a customer.
5. **Turn on** publishes the draft and starts it for responses from then on.

Changes to a workflow that is on wait as a draft until they are published. Each published version is kept, and every run says which one it used. **Settings → Published versions** lists them, and opens each to read.

A form's own **Automation** tab lists the workflows its responses start. They are the same workflows, not copies. A response and a contact show what was done about them.

| Status | Means |
| --- | --- |
| Draft | Never published |
| On | Runs for every accepted response to its form |
| Paused | Does nothing. Responses that arrive meanwhile are not caught up on |
| Archived | Put away. Can be restored, paused |

## The confirmation email

- Plain text: a subject, a message, and one optional link to a page on the business's own verified website.
- **It goes only to people who ask for it.** While the workflow is on and emails go, the form has a box, never ticked in advance: "Receive an email confirming your submission (optional)". Whoever leaves it gets no email; their response counts all the same, and the history says why. Forms on a business's own server send the same choice.
- It comes from a sender name the business can choose (its workspace's name otherwise), always followed by "via Nithly", at Nithly's sending address. The name has to resemble the workspace's name or one of its verified websites. Replies go to an address somebody confirmed, or nowhere, and the email says which.
- Every email says why it was sent, and has a link to stop them. That link stops **that business's** confirmations only. It doesn't change marketing choices or anything from other businesses.
- One person gets at most one a day from one form, two from one business and three from all of Nithly, so nobody can use a form to flood someone.
- Confirmations are a service message about a form somebody just sent. The box asks for that one email. It isn't marketing consent, and never changes it.
- **Every workspace has them**, with nothing to ask for. They can be written, published and turned on before Nithly has started sending, or while it is paused. The page then says that no emails go yet, tags work as usual, and responses from that time aren't emailed later.
- Nithly has a daily number of emails for everyone. When it is used up, a confirmation waits while it can still arrive within 12 hours, and is otherwise not sent. The history says so.

Nithly may stop the emails of one workflow or of a workspace when too many bounce or are reported as spam. The workflow, its history and the page below say so. Tags go on.

**Settings → Workspace → Email** shows whether this workspace can send, today's count and the reply addresses.

## What the history says

A run opens beside the list with each action, what became of it, and what to do when something went wrong.

| Email | Means |
| --- | --- |
| Sent | The email service accepted it |
| Delivered | Their mail server accepted it. Not that it was read, or that it missed the spam folder |
| Delayed | Their mail server isn't accepting it yet |
| Bounced | Their mail server refused it |
| Reported as spam | They said so in a mail program that tells. Gmail doesn't |
| Not confirmed | It may have gone. Nithly doesn't send it again, because that could be a second email |

Nithly shows no opening or completion rates: it doesn't track either.

The history names nobody. People who may read responses can follow a run to its response, and a response or contact shows its own runs.

## When things change

- **Marked as spam, or restricted:** what hasn't happened yet is stopped. Undoing that carries it on, unless the workflow went off in between.
- **Marked not spam:** the workflow runs then. A confirmation is still sent only within 12 hours of the response.
- **An address corrected while an email is being retried:** the retry stops. It never goes to the new address by itself.
- **A response deleted:** its runs and email records go with it.
- **An API key revoked:** its waiting emails stop.

## Who can do what

Owners and administrators can do everything. Members have none of it until someone gives it to them, in the invitation or on the Team page: view, edit, or turn on. Editing isn't enough to change what customers get. Turning on a workflow that adds tags also needs permission to edit contacts.

## Not here yet

Conditions, delays, steps in order, marketing emails, other triggers and actions, answers inside the email, and images or designs.
