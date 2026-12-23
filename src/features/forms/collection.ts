import type { CollectionBlocker } from '@/api/contracts/contracts';

/**
 * Why a workspace can't take real responses, in order of precedence: a support hold first (shown
 * as a status, never with its reason), then what the owner can do. `from` is where the reasons
 * are read: on a form they point to the Privacy page, and a missing policy can be the form's own;
 * on the Privacy page itself they say only what to do.
 */
export const collectionReasons = (
  blockers: readonly CollectionBlocker[],
  from: 'form' | 'workspace',
) => {
  const where = from === 'form' ? ' in Settings → Privacy' : '';
  return blockers.map((blocker) => {
    switch (blocker) {
      case 'suspended':
        return 'Real responses are suspended for this workspace. Contact Nithly support to find out more.';
      case 'review_rejected':
        return 'After a review, real responses stay off for this workspace. Contact Nithly support to find out more.';
      case 'under_review':
        return 'Nithly is reviewing this workspace, so real responses are paused. We’ll contact your privacy contact if we need anything.';
      case 'agreements_unavailable':
        return 'Nithly hasn’t published its Terms and data processing agreement yet, so real responses can’t start.';
      case 'agreements_not_accepted':
        return `Accept Nithly’s Terms and data processing agreement${where}.`;
      case 'controller_missing':
        return `Add the name of the business responsible for the data${where}.`;
      case 'contact_missing':
        return `Add an email address for privacy questions${where}.`;
      case 'policy_missing':
        return from === 'form'
          ? 'Add a privacy policy link in Settings → Privacy, or give this form its own.'
          : 'Add a privacy policy link, or give every form its own in its settings.';
      case 'retention_unconfirmed':
        return `Confirm how long responses are kept${where}.`;
    }
  });
};

const ownerActions: readonly CollectionBlocker[] = [
  'agreements_not_accepted',
  'controller_missing',
  'contact_missing',
  'policy_missing',
  'retention_unconfirmed',
];

/** True when something on the Privacy page is left for the owner to do. */
export const needsPrivacySetup = (blockers: readonly CollectionBlocker[]) =>
  blockers.some((blocker) => ownerActions.includes(blocker));
