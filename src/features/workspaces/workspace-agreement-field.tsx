import { useEffect, useState } from 'react';
import type { PublishedAgreements } from '@/api/contracts/contracts';
import { formFailure } from '@/api/transport';
import { RequestError } from '@/app/layout';
import { identityApi } from '@/features/identity/api';
import { accepted, AgreementCheckbox, DocumentLink } from '@/features/identity/agreement-checkbox';

export type WorkspaceAgreements = PublishedAgreements['workspace'];

/**
 * The agreements a new workspace accepts as it is created, as the form sent them: none when Nithly
 * hasn't published any, an error when they're shown but not accepted.
 */
export const readWorkspaceAgreements = (fields: FormData) => {
  const termsVersion = fields.get('termsVersion');
  const dpaVersion = fields.get('dpaVersion');
  if (termsVersion === null && dpaVersion === null) {
    return { agreements: undefined };
  }
  if (fields.get('acceptAgreements') !== accepted) {
    return { agreementError: 'Accept the agreements to create the workspace.' };
  }
  return { agreements: { termsVersion, dpaVersion } };
};

/** Loads the published agreements while a form that needs them is shown. */
export const usePublishedWorkspaceAgreements = (active: boolean) => {
  const [state, setState] = useState<
    { agreements: WorkspaceAgreements } | { error: ReturnType<typeof formFailure> } | undefined
  >();
  useEffect(() => {
    if (!active) {
      return;
    }
    const request = new AbortController();
    void identityApi.publishedAgreements(request.signal).then(
      ({ workspace }) => {
        if (!request.signal.aborted) setState({ agreements: workspace });
      },
      (error: unknown) => {
        if (!request.signal.aborted) setState({ error: formFailure(error) });
      },
    );
    return () => request.abort();
  }, [active]);
  return state;
};

/**
 * Accepting Nithly's Terms and processing agreement for the business, as the workspace is created.
 * Nothing when they aren't published: the Privacy page asks once they are.
 */
export const WorkspaceAgreementField = ({
  state,
  error,
  disabled,
}: {
  state: ReturnType<typeof usePublishedWorkspaceAgreements>;
  error: string | undefined;
  disabled: boolean;
}) => {
  if (!state) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading Nithly’s agreements…
      </p>
    );
  }
  if ('error' in state) {
    return <RequestError {...state.error} />;
  }
  const { agreements } = state;
  if (!agreements) {
    return null;
  }
  return (
    <div key={`${agreements.termsVersion} ${agreements.dpaVersion}`}>
      <input type="hidden" name="termsVersion" value={agreements.termsVersion} />
      <input type="hidden" name="dpaVersion" value={agreements.dpaVersion} />
      <AgreementCheckbox name="acceptAgreements" error={error} disabled={disabled}>
        I accept Nithly’s <DocumentLink href={agreements.termsUrl}>Terms of Service</DocumentLink>{' '}
        and <DocumentLink href={agreements.dpaUrl}>data processing agreement</DocumentLink> on
        behalf of this business.
      </AgreementCheckbox>
    </div>
  );
};

/** Whether the form can be sent: the agreements, if any, have loaded. */
export const agreementsLoaded = (state: ReturnType<typeof usePublishedWorkspaceAgreements>) =>
  state !== undefined && 'agreements' in state;
