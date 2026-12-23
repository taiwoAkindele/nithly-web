import { useState, type ChangeEvent, type SubmitEvent } from 'react';
import {
  maxPasswordLength,
  minNewPasswordLength,
  requestRegistrationLink,
} from '@/api/contracts/contracts';

export const validateAccountEmail = (fields: FormData) => ({
  email: requestRegistrationLink.shape.email.safeParse(fields.get('email')).success
    ? undefined
    : 'Enter a valid email address.',
});

export const validateNewPassword = (fields: FormData) => {
  const password = fields.get('password');
  const confirmation = fields.get('confirmation');
  let passwordError: string | undefined;
  if (typeof password !== 'string' || password.length < minNewPasswordLength) {
    passwordError = `Use at least ${minNewPasswordLength} characters.`;
  } else if (password.length > maxPasswordLength) {
    passwordError = `Use no more than ${maxPasswordLength} characters.`;
  }

  let confirmationError: string | undefined;
  if (!confirmation) {
    confirmationError = 'Confirm your password.';
  } else if (confirmation !== password) {
    confirmationError = 'The passwords must match.';
  }
  return { password: passwordError, confirmation: confirmationError };
};

type FieldErrors = Record<string, string | undefined>;
type Validate = (fields: FormData) => FieldErrors;

export const useLiveValidation = (validate: Validate) => {
  const [state, setState] = useState<{
    edited: Set<string>;
    errors: FieldErrors;
  }>(() => ({ edited: new Set(), errors: {} }));

  const onChange = (event: ChangeEvent<HTMLFormElement>) => {
    if (!(event.target instanceof HTMLInputElement)) {
      return;
    }
    const edited = new Set(state.edited).add(event.target.name);
    const result = validate(new FormData(event.currentTarget));
    const errors = Object.fromEntries(Object.entries(result).filter(([name]) => edited.has(name)));
    setState({ edited, errors });
  };

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    const errors = validate(new FormData(event.currentTarget));
    setState({ edited: new Set(Object.keys(errors)), errors });
    const invalid = Object.keys(errors).find((name) => errors[name]);
    if (invalid) {
      event.preventDefault();
      // A control that isn't a native input (a checkbox) names its field with data-field.
      const form = event.currentTarget;
      const input =
        form.querySelector(`[data-field="${invalid}"]`) ?? form.elements.namedItem(invalid);
      if (input instanceof HTMLElement) {
        input.focus();
      }
    }
  };

  return { errors: state.errors, formProps: { noValidate: true, onChange, onSubmit } };
};
