import * as React from 'react';
import { useSession } from '@/auth/session';
import { useConnectedRecords } from '@/records/connected-records';
import { calendarDate } from '@/records/model';
import { recordService } from '@/records/record-service';
import { maintenanceView, type Suggestion } from './maintenance';

let dismissed: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const snapshot = () => dismissed;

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
  } = useConnectedRecords();
  const { getUnlockedSignal } = useSession();
  const today = useToday();
  const hidden = React.useSyncExternalStore(subscribe, snapshot);
  const view = React.useMemo(
    () => maintenanceView(records, reminders, catalog, passwordFindings, today, hidden),
    [records, reminders, catalog, passwordFindings, today, hidden],
  );
  const dismiss = ({ id, record }: Suggestion) => {
    if (
      getUnlockedSignal()?.aborted !== false ||
      !recordService.hasRecord(record.ref) ||
      dismissed.has(id)
    )
      return;
    dismissed = new Set([...dismissed, id]);
    for (const listener of listeners) listener();
  };
  return { view, today, dismiss };
};
