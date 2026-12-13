import * as React from 'react';
import { useWorkspace } from '@/accounts/workspace-provider';
import { useSession } from '@/auth/session';
import type { AttachmentScope, AttachmentService } from './attachment-service';

const connectAttachments = (
  attachmentService: AttachmentService,
  getUnlockedSignal: () => AbortSignal | undefined,
) => {
  let snapshot: { key: string | undefined; scope: AttachmentScope } | undefined;
  return {
    snapshot: () => snapshot,
    subscribe: (key: string | undefined, notify: () => void) => {
      const unlocked = getUnlockedSignal();
      if (!unlocked || unlocked.aborted) return () => undefined;
      const route = new AbortController();
      const scope = attachmentService.open(AbortSignal.any([unlocked, route.signal]));
      const update = () => {
        snapshot = scope.signal.aborted ? undefined : { key, scope };
        notify();
      };
      const unsubscribe = attachmentService.subscribe(update);
      scope.signal.addEventListener('abort', update, { once: true });
      update();
      return () => {
        scope.signal.removeEventListener('abort', update);
        unsubscribe();
        route.abort();
        snapshot = undefined;
      };
    },
  };
};

export const useAttachmentScope = (key?: string) => {
  const { getUnlockedSignal } = useSession();
  const { attachments } = useWorkspace();
  const connection = React.useMemo(
    () => connectAttachments(attachments, getUnlockedSignal),
    [attachments, getUnlockedSignal],
  );
  const subscribe = React.useCallback(
    (notify: () => void) => connection.subscribe(key, notify),
    [connection, key],
  );
  const current = React.useSyncExternalStore(subscribe, connection.snapshot);
  return current?.key === key ? current?.scope : undefined;
};
