import type { FormDetail } from '@/api/compatible';
import { ExternalLink } from 'lucide-react';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { collectionReasons, needsPrivacySetup } from './collection';
import { submissionKeys } from '@/api/contracts/contracts';
import { CopyField } from '@/components/copy-field';

const attribute = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

/**
 * What a website pastes to show the form. The iframe works on its own at a fixed height; the
 * script, if present, sizes it to fit.
 */
export const embedCode = (links: NonNullable<FormDetail['links']>, title: string) =>
  [
    `<iframe src="${attribute(`${links.page}?embed=1`)}" title="${attribute(title || 'Form')}" data-nithly-form loading="lazy" style="width:100%;height:640px;border:0"></iframe>`,
    `<script src="${attribute(links.embedScript)}" async></script>`,
  ].join('\n');

/**
 * Why the shared form won't take responses yet, in the order to fix them. A closed or archived
 * form is already explained above the tabs, so it isn't repeated here.
 */
const blockers = (form: FormDetail) => {
  if (form.status === 'archived') return [];
  const reasons: string[] = [];
  if (form.currentVersion === null) reasons.push('Publish this form so people can answer it.');
  if (form.website.status === 'archived') {
    reasons.push(`${form.website.name} is archived. Restore the website to take responses.`);
  } else if (!form.website.productionEligible) {
    reasons.push(`Verify ${form.website.name}’s domain to take responses.`);
  }
  reasons.push(...collectionReasons(form.collection.blockers, 'form'));
  return reasons;
};

export const FormShare = ({
  form,
  organizationId,
  canOpenPrivacy,
  canManageKeys,
}: {
  form: FormDetail;
  organizationId: string;
  /** Only people who can see the Privacy page are sent there. */
  canOpenPrivacy: boolean;
  canManageKeys: boolean;
}) => {
  const { links } = form;
  if (!links) {
    return (
      <Alert variant="info" title="Sharing isn’t set up yet">
        This server has no public address for forms. Ask whoever runs Nithly for your team to set
        one up.
      </Alert>
    );
  }
  const reasons = blockers(form);
  return (
    <div className="space-y-10">
      {reasons.length > 0 && (
        <Alert variant="warning" title="Not taking responses yet">
          <ul className="list-disc space-y-1 pl-5">
            {reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
          {!form.website.productionEligible && form.website.status === 'active' && (
            <Button asChild size="sm" className="mt-3">
              <Link to={`/organizations/${organizationId}/websites/${form.website.id}`}>
                Go to {form.website.name}
              </Link>
            </Button>
          )}
          {canOpenPrivacy &&
            form.website.productionEligible &&
            needsPrivacySetup(form.collection.blockers) && (
              <Button asChild size="sm" className="mt-3">
                <Link to={`/organizations/${organizationId}/settings/privacy`}>
                  Go to Privacy settings
                </Link>
              </Button>
            )}
        </Alert>
      )}
      <section aria-labelledby="share-link" className="space-y-3">
        <h2 id="share-link" className="text-lg font-semibold">
          Link
        </h2>
        <p className="text-sm text-muted-foreground">
          Share the form’s own page by email, in messages or on social media.
        </p>
        <div className="rounded-xl border border-divider bg-surface p-4 sm:p-5 space-y-3">
          <CopyField label="Form link" value={links.page} />
          <a
            href={links.page}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-medium"
          >
            Open the form
            <ExternalLink aria-hidden className="size-4" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </div>
        <p className="text-sm text-muted-foreground">
          To check everything end to end, open the form and send a response as a customer would. It
          arrives under Responses, emails your team and counts as a conversion, like any other. Use
          an address you own.
        </p>
      </section>
      <section aria-labelledby="share-embed" className="space-y-3">
        <h2 id="share-embed" className="text-lg font-semibold">
          Embed on your website
        </h2>
        <p className="text-sm text-muted-foreground">
          Paste this code where the form should appear. It shows only on {form.website.name}’s
          verified domains. The script sizes the form to fit; without it the form still works at a
          fixed height.
        </p>
        <div className="rounded-xl border border-divider bg-surface p-4 sm:p-5">
          <CopyField label="Embed code" value={embedCode(links, form.draft.title)} />
        </div>
      </section>
      {form.apiGuide && (
        <ServerSubmissionGuide
          guide={form.apiGuide}
          keysPath={
            canManageKeys
              ? `/organizations/${organizationId}/websites/${form.website.id}#api-keys`
              : undefined
          }
        />
      )}
    </div>
  );
};

const ServerSubmissionGuide = ({
  guide,
  keysPath,
}: {
  guide: NonNullable<FormDetail['apiGuide']>;
  keysPath: string | undefined;
}) => {
  const fieldKeys = submissionKeys(guide.fields);
  const example = [
    `curl --request POST "${guide.endpoint}" \\\n`,
    '  --header "Authorization: Bearer $NITHLY_API_KEY" \\\n',
    '  --header "Idempotency-Key: $SUBMISSION_ID" \\\n',
    '  --header "Content-Type: application/json" \\\n',
    '  --data-binary @submission.json',
  ].join('');
  return (
    <section aria-labelledby="share-server" className="space-y-3">
      <h2 id="share-server" className="text-lg font-semibold">
        Use your own server
      </h2>
      <p className="text-sm text-muted-foreground">
        Send responses as JSON from your server. Keep the API key in a server environment variable.
        Your own form is responsible for its privacy notice and spam filtering.
      </p>
      <p className="text-sm text-muted-foreground">
        Verify the website’s domain before sending responses. Use the key from the same Nithly
        deployment as this endpoint.
      </p>
      {keysPath && (
        <Link to={keysPath} className="text-sm font-medium underline">
          Manage API keys
        </Link>
      )}
      <div className="space-y-4 rounded-xl border border-divider bg-surface p-4 sm:p-5">
        <CopyField label="Submission endpoint" value={guide.endpoint} />
        <p className="text-sm text-muted-foreground">
          Use the keys below in <code>answers</code> for published version {guide.version}. For
          choice fields, send the key beside each option. You can also use the IDs.
        </p>
        <p className="text-sm text-muted-foreground">
          Publishing a renamed label changes its key. Use the ID to keep your integration working
          across label changes. When labels produce the same key, use their IDs.
        </p>
        <div
          className="overflow-x-auto"
          role="region"
          aria-label="Published field keys"
          tabIndex={0}
        >
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Published form fields</caption>
            <thead>
              <tr>
                <th scope="col">Key</th>
                <th scope="col">ID</th>
                <th scope="col">Label</th>
                <th scope="col">Type</th>
                <th scope="col">Required</th>
              </tr>
            </thead>
            <tbody>
              {guide.fields.map((field) => {
                const optionKeys = submissionKeys(field.options ?? []);
                return (
                  <tr key={field.id} className="border-t border-divider align-top">
                    <td className="py-2 pr-3">
                      <code>{fieldKeys.get(field.id) ?? field.id}</code>
                    </td>
                    <td className="py-2 pr-3">
                      <code>{field.id}</code>
                    </td>
                    <td className="py-2 pr-3">
                      {field.label}
                      {field.options && (
                        <ul className="mt-1 text-muted-foreground">
                          {field.options.map((option) => (
                            <li key={option.id}>
                              {option.label} <code>{optionKeys.get(option.id) ?? option.id}</code>
                              {optionKeys.has(option.id) && (
                                <>
                                  {' '}
                                  (<code>{option.id}</code>)
                                </>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="py-2 pr-3">{field.type.replaceAll('_', ' ')}</td>
                    <td className="py-2">{field.required ? 'Yes' : 'No'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {guide.consentWording && (
          <div className="space-y-2 text-sm">
            <p>Show this wording with an unticked checkbox.</p>
            <blockquote className="border-l-2 border-divider pl-3">
              {guide.consentWording}
            </blockquote>
            <p>
              If the respondent opts in, send <code>marketingConsent: true</code> and{' '}
              <code>consentVersion: {guide.version}</code>.
            </p>
          </div>
        )}
        <p className="text-sm text-muted-foreground">
          If a workflow confirms this form’s responses by email, offer that with an unticked
          checkbox of your own, such as “Receive an email confirming your submission”. Send{' '}
          <code>confirmationEmail: true</code> only for people who tick it. Without it, the response
          is accepted and no email is sent.
        </p>
        <p className="text-sm text-muted-foreground">
          Save the JSON body in <code>submission.json</code>. Use the same submission ID for every
          retry of that response.
        </p>
        <pre className="rounded-md border border-divider p-3 text-xs whitespace-pre-wrap wrap-anywhere">
          <code>{example}</code>
        </pre>
      </div>
    </section>
  );
};
