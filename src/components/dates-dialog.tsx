import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

/** Chooses the first and last day a list covers; either can be left open. */
export const DatesDialog = ({
  title,
  description,
  submit,
  from,
  to,
  onApply,
  onClose,
}: {
  title: string;
  description: string;
  submit: string;
  from: string;
  to: string;
  onApply: (from: string, to: string) => void;
  onClose: () => void;
}) => {
  const [dates, setDates] = useState({ from, to });
  const reversed = Boolean(dates.from && dates.to && dates.from > dates.to);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (reversed) return;
            onApply(dates.from, dates.to);
            onClose();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="From">
              {(control) => (
                <Input
                  {...control}
                  type="date"
                  value={dates.from}
                  onChange={(event) => setDates({ ...dates, from: event.target.value })}
                />
              )}
            </Field>
            <Field
              label="To"
              announceError
              error={reversed ? 'The end date is before the start date.' : undefined}
            >
              {(control) => (
                <Input
                  {...control}
                  type="date"
                  value={dates.to}
                  onChange={(event) => setDates({ ...dates, to: event.target.value })}
                />
              )}
            </Field>
          </div>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => {
                onApply('', '');
                onClose();
              }}
            >
              Any dates
            </Button>
            <Button type="submit">{submit}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
