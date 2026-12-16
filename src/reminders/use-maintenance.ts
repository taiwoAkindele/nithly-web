import * as React from 'react';
import { useWorkspace } from '@/accounts/workspace-provider';
import { useSession } from '@/auth/session';
import { useConnectedRecords } from '@/records/connected-records';
import { calendarDate } from '@/records/model';
import { maintenanceView, type Suggestion } from './maintenance';

export const useToday = () => {
  const [today, setToday] = React.useState(() => calendarDate(new Date()));
  React.useEffect(() => {
    let timer: number;
    const update = () => {
      window.clearTimeout(timer);
      const now = new Date();
      setToday(calendarDate(now));
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      timer = window.setTimeout(update, Math.min(midnight.getTime() - now.getTime(), 60_000));
    };
    update();
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return today;
};

export const useMaintenance = () => {
  const {
    data: { records, reminders },
    catalog,
    passwordFindings,
    projections,
  } = useConnectedRecords();
  const { getUnlockedSignal } = useSession();
  const { records: recordService, dismissals } = useWorkspace();
  const today = useToday();
  const hidden = React.useSyncExternalStore(dismissals.subscribe, dismissals.snapshot);
  // Shared with the other pages of this session: opening Reminders after Home
  // reuses Home's view until a record, reminder, password finding, dismissal or
  // the date changes.
  const view = React.useMemo(
    () =>
      projections.remember(
        'maintenance',
        [records, reminders, catalog, passwordFindings, today, hidden],
        () => maintenanceView(records, reminders, catalog, passwordFindings, today, hidden),
      ),
    [projections, records, reminders, catalog, passwordFindings, today, hidden],
  );
  const dismiss = ({ id, record }: Suggestion) => {
    if (
      getUnlockedSignal()?.aborted !== false ||
      !recordService.hasRecord(record.ref) ||
      hidden.has(id)
    )
      return;
    dismissals.dismiss(id);
  };
  return { view, today, dismiss };
};
