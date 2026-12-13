import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/toast';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { BusyButton } from '../auth/form-parts';
import { AccountErrorAlert, ActionDialog } from './dialog-frame';
import {
  isReminderChannel,
  reminderChannelLabels,
  useSetReminderChannel,
  useReminderChannel,
  type ReminderChannel,
} from '@/reminders/notification-preferences';

const ChannelContent = ({ close }: { close: () => void }) => {
  const current = useReminderChannel();
  const setReminderChannel = useSetReminderChannel();
  const notify = useToast();
  const [choice, setChoice] = React.useState<ReminderChannel>(current);
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const labelId = React.useId();

  const save = async () => {
    setFailed(false);
    setBusy(true);
    const saved = await setReminderChannel(choice);
    setBusy(false);

    if (!saved) {
      setFailed(true);
      return;
    }
    notify({
      title: choice === 'email' ? 'Email reminders on' : 'Email reminders off',
      variant: 'success',
    });
    close();
  };

  return (
    <>
      <AccountErrorAlert error={failed ? 'unavailable' : undefined} />
      <div className="flex flex-col gap-2">
        <Label id={labelId} asChild>
          <span>Email reminders</span>
        </Label>
        <ToggleGroup
          type="single"
          value={choice}
          onValueChange={(value) => {
            if (isReminderChannel(value)) setChoice(value);
          }}
          aria-labelledby={labelId}
          className="flex-wrap"
        >
          {Object.entries(reminderChannelLabels).map(([value, label]) => (
            <ToggleGroupItem key={value} value={value}>
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <BusyButton busy={busy} busyLabel="Saving…" onClick={save}>
        Save
      </BusyButton>
    </>
  );
};

export const ReminderChannelDialog = () => {
  return (
    <ActionDialog
      trigger={<Button variant="secondary">Change</Button>}
      title="Email reminders"
      coverToasts
      description="Nithly emails you when a reminder is due. The email never includes record names, dates or notes."
    >
      {(close) => <ChannelContent close={close} />}
    </ActionDialog>
  );
};
