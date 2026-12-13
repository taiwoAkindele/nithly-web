import * as React from 'react';
import { Link } from 'react-router';
import { useSession } from '@/auth/session';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { PageHeader } from '@/layouts/page-header';
import {
  reminderEmailPreview,
  simulateReminderEmail,
  useReminderChannel,
  type ReminderChannel,
} from '@/reminders/notification-preferences';
import { ReminderChannelDialog } from './reminder-channel-dialog';
import { SettingRow, SettingsCard } from './settings-layout';

const channelDetail: Record<ReminderChannel, string> = {
  off: 'Off. Reminders appear only in Nithly while it’s unlocked.',
  email: 'Email. Messages say only that a reminder is due.',
};

const EmailPreview = ({ enabled }: { enabled: boolean }) => {
  const { getUnlockedSignal } = useSession();
  const channel = useReminderChannel();
  const [result, setResult] = React.useState<ReturnType<typeof simulateReminderEmail>>();
  const simulate = (outcome: 'delivered' | 'failed') =>
    setResult(simulateReminderEmail(getUnlockedSignal(), channel, outcome));

  return (
    <>
      <div className="space-y-1 rounded-md border border-divider bg-surface p-4">
        <p className="font-semibold">{reminderEmailPreview.subject}</p>
        <p className="text-sm text-muted-foreground">{reminderEmailPreview.message}</p>
      </div>
      <div>
        {enabled ? (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => simulate('delivered')}>
              {result === 'failed' ? 'Retry simulation' : 'Simulate delivery'}
            </Button>
            <Button variant="secondary" onClick={() => simulate('failed')}>
              Simulate failure
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Turn on email reminders to try delivery.</p>
        )}
        <div role="status">
          {result === 'delivered' && (
            <p className="mt-3 text-success">Simulated delivery succeeded.</p>
          )}
        </div>
        <div role="alert">
          {result === 'failed' && (
            <p className="mt-3 text-destructive">
              Simulated delivery failed. You can retry the simulation.
            </p>
          )}
          {result === 'unavailable' && (
            <p className="mt-3 text-destructive">Email simulation is unavailable.</p>
          )}
        </div>
      </div>
    </>
  );
};

export const ReminderNotificationsPage = () => {
  const channel = useReminderChannel();

  return (
    <>
      <PageHeader
        title="Reminder notifications"
        description="Choose how Nithly tells you about reminders when you’re away."
      />
      <div className="flex flex-col gap-4">
        <SettingsCard title="Delivery">
          <SettingRow title="In Nithly" detail="Always on. Shown on Home and in Reminders.">
            <Button asChild variant="secondary">
              <Link to="/reminders">Open reminders</Link>
            </Button>
          </SettingRow>
          <SettingRow title="Email reminders" detail={channelDetail[channel]}>
            <div className="flex flex-wrap gap-2">
              <ReminderChannelDialog />
              <Dialog>
                <DialogTrigger asChild>
                  <Button variant="ghost">Preview email</Button>
                </DialogTrigger>
                <DialogContent data-cover-toasts="">
                  <DialogHeader>
                    <DialogTitle>Email preview</DialogTitle>
                    <DialogDescription>
                      Try a simulated reminder email. This demo sends no email.
                    </DialogDescription>
                  </DialogHeader>
                  <EmailPreview enabled={channel === 'email'} />
                </DialogContent>
              </Dialog>
            </div>
          </SettingRow>
        </SettingsCard>
        <p className="text-sm text-muted-foreground">
          Sample account. No email is sent, and changes here are kept only until you refresh.
        </p>
      </div>
    </>
  );
};
