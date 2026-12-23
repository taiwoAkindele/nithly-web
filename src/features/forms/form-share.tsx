import { ExternalLink } from 'lucide-react';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { collectionReasons, needsPrivacySetup } from './collection';
import type { FormDetail } from '@/api/contracts/contracts';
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
}: {
  form: FormDetail;
  organizationId: string;
  /** Only people who can see the Privacy page are sent there. */
  canOpenPrivacy: boolean;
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
        <div className="rounded-md border border-divider bg-surface p-4 sm:p-5 space-y-3">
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
        <div className="rounded-md border border-divider bg-surface p-4 sm:p-5">
          <CopyField label="Embed code" value={embedCode(links, form.draft.title)} />
        </div>
      </section>
    </div>
  );
};
