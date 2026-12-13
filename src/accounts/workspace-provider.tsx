import * as React from 'react';
import { useSession } from '@/auth/session';
import { createReminderCommands } from '@/reminders/commands';
import { workspaces, type Workspace } from './workspaces';

const WorkspaceContext = React.createContext<Workspace | null>(null);

/**
 * Supplies the signed-in account's own workspace to the unlocked shell, and
 * nothing else: no screen can name another account's workspace.
 *
 * Everything under it is keyed by the account, so switching accounts unmounts
 * every private provider, preview, draft and search result of the previous one.
 * This is a convenience boundary, not the authorization: each service still
 * checks the account and the session's signal itself.
 */
export const WorkspaceProvider = ({ children }: { children: React.ReactNode }) => {
  const { session } = useSession();
  const accountId = session.status === 'unlocked' ? session.accountId : undefined;
  const workspace = workspaces.of(accountId);

  // Fail closed: no unlocked, active account, no private workspace.
  if (!accountId || !workspace) return null;

  return (
    <WorkspaceContext.Provider value={workspace}>
      <React.Fragment key={accountId}>{children}</React.Fragment>
    </WorkspaceContext.Provider>
  );
};

export const useWorkspace = (): Workspace => {
  const context = React.useContext(WorkspaceContext);
  if (!context) throw new Error('useWorkspace needs the unlocked WorkspaceProvider');
  return context;
};

export const useRecordService = () => useWorkspace().records;

/** Reminder commands bound to the signed-in account's records. */
export const useReminderCommands = () => {
  const records = useRecordService();
  return React.useMemo(() => createReminderCommands(records), [records]);
};
