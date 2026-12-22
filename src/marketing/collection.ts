import type { CollectionBlocker } from './contracts';

/**
 * Why a workspace can't take real responses yet, in the order to fix them. `from` is where the
 * reasons are read: on a form they point to the Privacy page, and a missing policy can be the
 * form's own; on the Privacy page itself they say only what to do.
 */
export const collectionReasons = (
  blockers: readonly CollectionBlocker[],
  from: 'form' | 'workspace',
) => {
  const where = from === 'form' ? ' in Settings → Privacy' : '';
  return blockers.map((blocker) => {
    switch (blocker) {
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
      case 'not_approved':
        return 'Nithly hasn’t turned on real responses for this workspace yet.';
    }
  });
};

/** True when something on the Privacy page is left to do, not only Nithly's approval. */
export const needsPrivacySetup = (blockers: readonly CollectionBlocker[]) =>
  blockers.some((blocker) => blocker !== 'not_approved');
