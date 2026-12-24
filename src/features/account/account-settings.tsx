import { useEffect, useRef, useState } from 'react';
import { BadgeCheck } from 'lucide-react';
import {
  useFetcher,
  useLoaderData,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from 'react-router';
import { ThemeSwitch } from '@/components/theme-switch';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { useToast } from '@/components/ui/toast';
import { useTheme } from '@/hooks/use-theme';
import { PageHeader } from '@/layouts/page-header';
import { formFailure, requireAuthentication } from '@/api/transport';
import { accountApi } from './api';
import { VerifyEmail } from './email-verification';
import { useLiveValidation, validateNewPassword } from '@/features/identity/auth-validation';
import {
  changeAccountPassword,
  maxPasswordLength,
  updateAccountProfile,
} from '@/api/contracts/contracts';
import { displayName, Initials, initialsOf } from '@/components/initials';
import { RequestError } from '@/app/layout';
import { NewPasswordFields } from '@/features/identity/new-password-fields';
import { SettingsRow, SettingsSection } from '@/app/settings-layout';

export const loadAccountProfile = ({ request }: LoaderFunctionArgs) =>
  requireAuthentication(accountApi.accountProfile(request.signal));

const profileInput = (fields: FormData) =>
  updateAccountProfile.safeParse({
    firstName: fields.get('firstName'),
    lastName: fields.get('lastName'),
  });

const validateProfile = (fields: FormData) => ({
  firstName: updateAccountProfile.shape.firstName.safeParse(fields.get('firstName')).success
    ? undefined
    : 'Use 80 characters or fewer.',
  lastName: updateAccountProfile.shape.lastName.safeParse(fields.get('lastName')).success
    ? undefined
    : 'Use 80 characters or fewer.',
});

export const saveAccountProfile = async ({ request }: ActionFunctionArgs) => {
  const input = profileInput(await request.formData());
  if (!input.success) {
    return { error: { message: 'Check your name and try again.' } };
  }
  try {
    await requireAuthentication(accountApi.updateAccountProfile(input.data, request.signal));
    return { saved: true };
  } catch (error) {
    return { error: formFailure(error) };
  }
};

/** Runs once per successful result, however often the component renders afterwards. */
const useOnSaved = (state: string, data: { saved?: boolean } | undefined, onSaved: () => void) => {
  const handled = useRef(data);
  useEffect(() => {
    if (state === 'idle' && data?.saved && handled.current !== data) {
      handled.current = data;
      onSaved();
    }
  }, [state, data, onSaved]);
};

const dateFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const NameForm = ({
  firstName,
  lastName,
  onDone,
}: {
  firstName: string;
  lastName: string;
  onDone: () => void;
}) => {
  const form = useFetcher<typeof saveAccountProfile>();
  const notify = useToast();
  const { errors, formProps } = useLiveValidation(validateProfile);
  const busy = form.state !== 'idle';
  useOnSaved(form.state, form.data, () => {
    notify({ title: 'Name saved.', variant: 'success' });
    onDone();
  });

  return (
    <form.Form {...formProps} method="post" className="max-w-lg space-y-4">
      {form.data?.error && <RequestError {...form.data.error} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" error={errors.firstName} announceError>
          {(control) => (
            <Input
              {...control}
              name="firstName"
              autoComplete="given-name"
              defaultValue={firstName}
              maxLength={80}
              autoFocus
            />
          )}
        </Field>
        <Field label="Last name" error={errors.lastName} announceError>
          {(control) => (
            <Input
              {...control}
              name="lastName"
              autoComplete="family-name"
              defaultValue={lastName}
              maxLength={80}
            />
          )}
        </Field>
      </div>
      {/* Same order and sizes as a dialog footer: Cancel, then the main action last. */}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save name'}
        </Button>
      </div>
    </form.Form>
  );
};

export const AccountProfilePage = () => {
  const profile = useLoaderData<typeof loadAccountProfile>();
  const [editingName, setEditingName] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const name = [profile.firstName, profile.lastName].filter(Boolean).join(' ');
  const shown = displayName(profile);

  const finishEditing = () => {
    setEditingName(false);
    requestAnimationFrame(() => editButton.current?.focus());
  };

  return (
    <>
      <PageHeader title="Profile" description="How you appear to people in your workspaces." />
      <div className="mb-8 flex items-center gap-4">
        <Initials kind="person" size="lg" text={initialsOf(name, profile.email)} />
        <div className="min-w-0">
          <p className="text-lg font-semibold wrap-anywhere">{shown}</p>
          {name && <p className="text-sm wrap-anywhere text-muted-foreground">{profile.email}</p>}
        </div>
      </div>
      <SettingsSection id="profile-details" title="Personal information">
        <SettingsRow
          label="Name"
          action={
            !editingName && (
              <Button
                ref={editButton}
                size="sm"
                variant="secondary"
                onClick={() => setEditingName(true)}
              >
                {name ? 'Edit name' : 'Add name'}
              </Button>
            )
          }
        >
          {editingName ? (
            <NameForm
              firstName={profile.firstName}
              lastName={profile.lastName}
              onDone={finishEditing}
            />
          ) : name ? (
            <span className="wrap-anywhere">{name}</span>
          ) : (
            <span className="text-muted-foreground">Not set. Your email address is shown.</span>
          )}
        </SettingsRow>
        <SettingsRow label="Email address">
          <span className="wrap-anywhere">{profile.email}</span>
          {profile.emailVerifiedAt ? (
            <p className="mt-1 flex items-center gap-1.5 text-muted-foreground">
              <BadgeCheck aria-hidden className="size-4 text-success" />
              Verified on
              <time dateTime={profile.emailVerifiedAt}>
                {dateFormat.format(new Date(profile.emailVerifiedAt))}
              </time>
            </p>
          ) : (
            <VerifyEmail key={profile.id} />
          )}
        </SettingsRow>
      </SettingsSection>
    </>
  );
};

const validatePasswordChange = (fields: FormData) => ({
  currentPassword: changeAccountPassword.shape.currentPassword.safeParse(
    fields.get('currentPassword'),
  ).success
    ? undefined
    : 'Enter your current password.',
  ...validateNewPassword(fields),
});

export const saveAccountPassword = async ({ request }: ActionFunctionArgs) => {
  const fields = await request.formData();
  const input = changeAccountPassword.safeParse({
    currentPassword: fields.get('currentPassword'),
    newPassword: fields.get('password'),
  });
  if (!input.success || input.data.newPassword !== fields.get('confirmation')) {
    return { error: { message: 'Check your passwords and try again.' } };
  }
  try {
    await requireAuthentication(accountApi.changeAccountPassword(input.data, request.signal));
    return { saved: true };
  } catch (error) {
    return { error: formFailure(error) };
  }
};

/**
 * Lives inside the dialog, so each opening starts with empty fields and no earlier error,
 * and an error never outlasts the dialog it belongs to.
 */
const ChangePasswordForm = ({ onDone }: { onDone: () => void }) => {
  const form = useFetcher<typeof saveAccountPassword>();
  const notify = useToast();
  const { errors, formProps } = useLiveValidation(validatePasswordChange);
  const busy = form.state !== 'idle';
  useOnSaved(form.state, form.data, () => {
    notify({
      title: 'Password changed.',
      description: 'Your other devices have been signed out.',
      variant: 'success',
    });
    onDone();
  });

  return (
    <form.Form {...formProps} method="post" className="space-y-4">
      {form.data?.error && <RequestError {...form.data.error} />}
      <Field label="Current password" error={errors.currentPassword} announceError>
        {(control) => (
          <PasswordInput
            {...control}
            name="currentPassword"
            autoComplete="current-password"
            maxLength={maxPasswordLength}
            required
            autoFocus
          />
        )}
      </Field>
      <NewPasswordFields passwordError={errors.password} confirmationError={errors.confirmation} />
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="secondary">Cancel</Button>
        </DialogClose>
        <Button type="submit" disabled={busy}>
          {busy ? 'Changing…' : 'Change password'}
        </Button>
      </DialogFooter>
    </form.Form>
  );
};

export const AccountSecurityPage = () => {
  const profile = useLoaderData<typeof loadAccountProfile>();
  const [changing, setChanging] = useState(false);

  return (
    <>
      <PageHeader title="Security" description="How you sign in to Nithly." />
      <SettingsSection id="sign-in" title="Sign-in">
        <SettingsRow label="Sign-in method">
          {profile.canChangePassword ? 'Email address and password' : 'External sign-in provider'}
          {!profile.canChangePassword && (
            <p className="text-muted-foreground">Manage your password with that provider.</p>
          )}
        </SettingsRow>
        {profile.canChangePassword && (
          <SettingsRow
            label="Password"
            action={
              <Button size="sm" variant="secondary" onClick={() => setChanging(true)}>
                Change password
              </Button>
            }
          >
            <p className="text-muted-foreground">
              Changing it keeps you signed in here and signs you out everywhere else.
            </p>
          </SettingsRow>
        )}
      </SettingsSection>
      <Dialog open={changing} onOpenChange={setChanging}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change password</DialogTitle>
            <DialogDescription>
              Enter your current password, then choose a new one of at least 15 characters.
            </DialogDescription>
          </DialogHeader>
          <ChangePasswordForm onDone={() => setChanging(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
};

export const AccountPreferencesPage = () => {
  const [theme, setTheme] = useTheme();
  return (
    <>
      <PageHeader title="Preferences" />
      <SettingsSection
        id="appearance"
        title="Appearance"
        description="Saved in this browser. Other browsers and devices keep their own choice."
      >
        <SettingsRow label="Theme">
          <ThemeSwitch theme={theme} setTheme={setTheme} />
        </SettingsRow>
      </SettingsSection>
    </>
  );
};
