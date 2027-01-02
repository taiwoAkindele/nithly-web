import { useId, useState } from 'react';
import { CircleAlertIcon } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import type { FormNotifications, NotificationDelivery } from '@/api/contracts/contracts';
import { formatDate } from './forms';
import { SettingsRow } from '@/app/settings-layout';

/** One label and tone per email status, wherever emails are listed. */
export const statusBadge: Record<
  NotificationDelivery['status'],
  { label: string; variant: 'success' | 'neutral' | 'danger' }
> = {
  sent: { label: 'Sent', variant: 'success' },
  pending: { label: 'Waiting to retry', variant: 'neutral' },
  uncertain: { label: 'Not confirmed', variant: 'neutral' },
  failed: { label: 'Not delivered', variant: 'danger' },
  skipped: { label: 'Not sent', variant: 'neutral' },
};

/** Why an email wasn't sent or delivered, in plain words. */
const reasonText = (delivery: NotificationDelivery) => {
  switch (delivery.reason) {
    case null:
      return null;
    case 'no_access':
      return 'They can no longer read responses.';
    case 'email_disabled':
      return 'Notification email is off on this server.';
    case 'attempts_exhausted':
      return 'Stopped after several tries.';
    case 'no_capacity':
      return delivery.status === 'pending'
        ? 'There is no room to send more emails now. Nithly tries again later.'
        : 'There was no room to send more emails for a day.';
    case 'email_service':
      return delivery.status === 'pending'
        ? 'The email service isn’t taking emails now. Nithly tries again later.'
        : 'The email service took no emails for a day.';
    case 'timeout':
    case 'network':
      return 'The email service didn’t answer in time.';
    default:
      return 'The email service refused it.';
  }
};

const personName = (person: { name: string | null; email: string }) => person.name ?? person.email;

const Person = ({
  person,
  checked,
  disabled,
  onChange,
}: {
  person: FormNotifications['people'][number];
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) => {
  const checkId = useId();
  const hintId = `${checkId}-hint`;
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <Checkbox
        id={checkId}
        checked={checked}
        disabled={disabled || !person.canReceive}
        className="mt-0.5"
        {...(!person.canReceive && { 'aria-describedby': hintId })}
        onCheckedChange={(next) => onChange(next === true)}
      />
      <div className="min-w-0">
        <Label htmlFor={checkId} className="font-normal wrap-anywhere">
          {personName(person)}
        </Label>
        {person.name && (
          <p className="text-sm text-muted-foreground wrap-anywhere">{person.email}</p>
        )}
        {!person.canReceive && (
          <p id={hintId} className="text-sm text-muted-foreground">
            Their role can’t read responses.
          </p>
        )}
      </div>
    </li>
  );
};

/**
 * Who hears about new responses, and what happened to the latest emails. Saving goes through the
 * page's action, so the page owns its feedback.
 */
export const FormNotificationsSection = ({
  notifications,
  editable,
  pending,
  error,
  onSave,
}: {
  notifications: FormNotifications;
  editable: boolean;
  pending: boolean;
  error: string | undefined;
  onSave: (userIds: string[]) => void;
}) => {
  const [chosen, setChosen] = useState(notifications.recipients);
  const changed =
    chosen.length !== notifications.recipients.length ||
    chosen.some((userId) => !notifications.recipients.includes(userId));
  const errorId = useId();
  const recipients = notifications.people.filter(({ id }) => notifications.recipients.includes(id));

  return (
    <section aria-labelledby="form-notifications" className="space-y-3">
      <h2 id="form-notifications" className="text-lg font-semibold">
        Notifications
      </h2>
      <p className="text-sm text-muted-foreground">
        Who gets an email about each new response. The email says only that a response arrived, with
        a link to this form; never the answers.
      </p>
      {!notifications.emailEnabled && (
        <Alert variant="info" title="Notification email is off">
          This server doesn’t send notification email yet, so each one is recorded as not sent.
        </Alert>
      )}
      {editable ? (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            onSave(chosen);
          }}
        >
          <fieldset {...(error && { 'aria-describedby': errorId })}>
            <legend className="sr-only">People to notify</legend>
            <ul className="divide-y divide-divider rounded-xl border border-divider bg-surface">
              {notifications.people.map((person) => (
                <Person
                  key={person.id}
                  person={person}
                  checked={chosen.includes(person.id)}
                  disabled={pending}
                  onChange={(checked) =>
                    setChosen((current) =>
                      checked
                        ? [...current, person.id]
                        : current.filter((userId) => userId !== person.id),
                    )
                  }
                />
              ))}
            </ul>
          </fieldset>
          {error && (
            <p
              id={errorId}
              className="flex items-start gap-1.5 text-sm font-medium text-destructive"
            >
              <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
              {error}
            </p>
          )}
          <Button type="submit" size="sm" disabled={!changed || pending}>
            {pending ? 'Saving…' : 'Save notifications'}
          </Button>
        </form>
      ) : (
        <dl className="divide-y divide-divider border-y border-divider">
          <SettingsRow label="Notified">
            {recipients.length === 0
              ? 'No one is notified about new responses.'
              : recipients.map(personName).join(', ')}
          </SettingsRow>
        </dl>
      )}

      <h3 className="pt-3 text-sm font-medium">Latest emails</h3>
      {notifications.recent.length === 0 ? (
        <p className="text-sm text-muted-foreground">No emails about this form yet.</p>
      ) : (
        <ul className="divide-y divide-divider rounded-xl border border-divider bg-surface text-sm">
          {notifications.recent.map((delivery) => {
            const reason = reasonText(delivery);
            return (
              <li
                key={delivery.id}
                className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3"
              >
                <span className="min-w-0 wrap-anywhere">
                  <span className="font-medium">
                    {delivery.recipient ? personName(delivery.recipient) : 'A former member'}
                  </span>
                  {reason && <span className="block text-muted-foreground">{reason}</span>}
                </span>
                <span className="flex items-center gap-2">
                  <Badge variant={statusBadge[delivery.status].variant}>
                    {statusBadge[delivery.status].label}
                  </Badge>
                  <span className="text-muted-foreground">{formatDate(delivery.at)}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
