# Forms

A form collects enquiries on a business's website, without the analytics script and without tracking consent. This release covers building and publishing a form, sharing it as a hosted page or an embed, receiving responses with spam handling and team emails, managing responses and personal data requests, and the privacy settings that real collection depends on.

## Journey

1. **Create.** From **Forms** (or a website), **New form** asks for a name and a website. The form opens in **Build** as a draft with an email question.
2. **Build.** Add questions (Short answer, Paragraph, Email, Phone number, Number, Dropdown, Checkboxes), mark them required, reorder and remove them. One email question identifies who responded. **Save draft** keeps the work; leaving with unsaved changes asks first. Another person's save is never overwritten: the editor explains and keeps the edits.
3. **Settings.** The form's privacy: an optional privacy policy link of its own (shown under the Submit button instead of the workspace's), how long accepted responses are kept, and an optional marketing consent box with its exact wording (never ticked in advance, never required). No purpose, lawful basis or notice is asked for. Team notifications: who hears about new responses, among people who can read them.
4. **Preview.** The form as people will see it, with its notice. **Send test response** answers the current draft; problems appear beside their questions. Test responses never count and tell only the sender.
5. **Publish.** Publishing turns the draft into a new version that never changes; responses keep the version they answered. **Publish changes** publishes later edits; until then the page shows "Unpublished changes". The list of what blocks publishing is shown in Build.
6. **Share.** The hosted link and the embed code, each with a copy button, and why the form doesn't take responses yet, in the order to fix them: publish it, verify the website's domain, complete the workspace's privacy settings and accept Nithly's agreements (or, rarely, a note that Nithly support is reviewing the workspace or has suspended it).
7. **Responses.** Production and test responses are kept apart. Filters for environment, status (Accepted or Spam) and period; an exact email search (sent in the request, never in the page address); pages of 20, 50 or 100. A response opens beside the list with its answers, conversion, consent, team emails, corrections and history. **Mark as spam** / **Mark as not spam**, **Correct** an answer, **Restrict processing**, **Withdraw marketing consent** and **Delete response** (after confirming). **Export CSV** downloads the filtered accepted responses.
8. **Close, reopen, archive, restore.** A closed form keeps its link but takes nothing; archiving moves it to the Archived tab.

**Use your own server** in Share gives the endpoint, published field keys and consent wording. Owners create Test and Live API keys from the website page. Test responses appear under **Test**, with no conversion or team email. Website archive revokes all keys permanently. Restoring the website allows the owner to create new keys.

## Workspace settings

- **Privacy** (owners): an optional privacy policy link (forms show it under the Submit button unless a form has its own), and retention for accepted, spam and test responses (defaults 365, 30 and 30 days, to confirm or change; changes apply to new responses). It also shows Nithly's Terms and data processing agreement to accept (or, when new versions are published, to accept or reject), lists what's still needed, and says when the workspace is collecting real responses.
- **Personal data** (owners): find someone's records by their exact address, download a copy, withdraw their marketing consent, or delete every record after typing the address again. Up to 500 records; more are handled by support.

## States and words

| Where | States |
|---|---|
| Form | Draft · Live · Closed · Archived |
| Response | Accepted · Spam · Restricted |
| Conversion | Counted · Voided · Not counted (test responses and spam) |
| Team email | Sent · Waiting to retry · Not confirmed · Not delivered · Not sent |
| Spam reasons | Filled in a field people can't see · Sent faster than a person could fill it in · One of many sent at once from one device |

A form takes real responses only when it is live, its website is active with a verified domain, the workspace's privacy settings are complete, an owner has accepted Nithly's agreements, and Nithly support hasn't placed the workspace under review or suspended it. Real responses then start by themselves. Otherwise the hosted page says "This form isn't accepting responses right now", and Share says why.

## Who can do what

Owners can do everything. Members can see forms, their versions and embed code, and nothing personal: no responses, exports or privacy settings. Actions are shown by permission, not role.

## Deliberately not here yet

File uploads, conditional questions, multiple pages, acknowledgement emails to respondents, contacts built from responses, conversion reports and attribution (conversions are recorded but there's no report yet), and an activity history. They appear when the capability behind them works.
