import { Field } from '@/components/ui/field';
import { PasswordInput } from '@/components/ui/password-input';
import { maxPasswordLength, minNewPasswordLength } from '@/api/contracts/contracts';

export const NewPasswordFields = ({
  passwordError,
  confirmationError,
}: {
  passwordError: string | undefined;
  confirmationError: string | undefined;
}) => (
  <>
    <Field
      label="New password"
      hint={passwordError ? undefined : `Use at least ${minNewPasswordLength} characters.`}
      error={passwordError}
      announceError
    >
      {(control) => (
        <PasswordInput
          {...control}
          name="password"
          autoComplete="new-password"
          minLength={minNewPasswordLength}
          maxLength={maxPasswordLength}
          required
        />
      )}
    </Field>
    <Field label="Confirm password" error={confirmationError} announceError>
      {(control) => (
        <PasswordInput
          {...control}
          name="confirmation"
          autoComplete="new-password"
          minLength={minNewPasswordLength}
          maxLength={maxPasswordLength}
          required
        />
      )}
    </Field>
  </>
);
