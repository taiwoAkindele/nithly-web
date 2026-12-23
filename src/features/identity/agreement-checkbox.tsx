import { useId, type ReactNode } from 'react';
import { CircleAlertIcon } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import type { PublishedAgreements } from '@/api/contracts/contracts';

/** A box ticked when the form is sent: `value` is what FormData holds for it. */
export const accepted = 'accepted';

/** A link to one of Nithly's documents, opened beside the form so nothing typed is lost. */
export const DocumentLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
    <span className="sr-only"> (opens in a new tab)</span>
  </a>
);

/**
 * A required, unticked checkbox with its label and error. The box carries `data-field`, so the
 * form's validation can move focus to it.
 */
export const AgreementCheckbox = ({
  name,
  error,
  disabled,
  children,
}: {
  name: string;
  error: string | undefined;
  disabled?: boolean;
  children: ReactNode;
}) => {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start gap-3">
        <Checkbox
          id={id}
          name={name}
          value={accepted}
          data-field={name}
          className="mt-0.5"
          disabled={disabled}
          aria-required
          {...(error ? { 'aria-invalid': true, 'aria-describedby': errorId } : {})}
        />
        <Label htmlFor={id} className="block font-normal">
          {children}
        </Label>
      </div>
      <div aria-live="polite" className="empty:sr-only">
        {error && (
          <p id={errorId} className="flex items-start gap-1.5 text-sm font-medium text-destructive">
            <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            {error}
          </p>
        )}
      </div>
    </div>
  );
};

type AccountAgreements = NonNullable<PublishedAgreements['account']>;

const termsMissing = 'Agree to the Terms of Service to create your account.';
const privacyMissing = 'Confirm you’ve read the Privacy Policy.';

/** Errors for the two boxes a new account ticks, for `useLiveValidation`. */
export const validateAccountAgreements = (fields: FormData) => ({
  acceptTerms: fields.get('acceptTerms') === accepted ? undefined : termsMissing,
  readPrivacy: fields.get('readPrivacy') === accepted ? undefined : privacyMissing,
});

/**
 * The versions a new account agreed to, as the form sent them, or null when a box is unticked.
 * The server checks they are still the published ones.
 */
export const readAccountAgreements = (fields: FormData) =>
  fields.get('acceptTerms') === accepted && fields.get('readPrivacy') === accepted
    ? { termsVersion: fields.get('termsVersion'), privacyVersion: fields.get('privacyVersion') }
    : null;

export const accountAgreementsMessage =
  'Agree to the Terms of Service and confirm you’ve read the Privacy Policy.';

/**
 * Agreeing to Nithly's Terms and reading its Privacy Policy, when an account is created. Give it a
 * `key` of the versions, so new versions clear the boxes.
 */
export const AccountAgreementFields = ({
  agreements,
  errors,
}: {
  agreements: AccountAgreements;
  errors: Record<string, string | undefined>;
}) => (
  <fieldset className="space-y-3">
    <legend className="sr-only">Nithly’s terms</legend>
    <input type="hidden" name="termsVersion" value={agreements.termsVersion} />
    <input type="hidden" name="privacyVersion" value={agreements.privacyVersion} />
    <AgreementCheckbox name="acceptTerms" error={errors['acceptTerms']}>
      I agree to Nithly’s <DocumentLink href={agreements.termsUrl}>Terms of Service</DocumentLink>.
    </AgreementCheckbox>
    <AgreementCheckbox name="readPrivacy" error={errors['readPrivacy']}>
      I’ve read Nithly’s <DocumentLink href={agreements.privacyUrl}>Privacy Policy</DocumentLink>.
    </AgreementCheckbox>
  </fieldset>
);
