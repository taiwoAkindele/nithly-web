import * as React from 'react';
import { type AccountResult, type SecuritySummary } from '@/account/account-service';
import { useAccountService } from '@/account/use-account-service';

/** Loads the security settings, and reloads them after a dialog changes something. */
export const useSecuritySummary = () => {
  const accountService = useAccountService();
  const [summary, setSummary] = React.useState<SecuritySummary>();
  const [failed, setFailed] = React.useState(false);

  const apply = React.useCallback((result: AccountResult<SecuritySummary>) => {
    setFailed(!result.ok);
    if (result.ok) setSummary(result.value);
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    void accountService.getSecuritySummary().then((result) => {
      if (!cancelled) apply(result);
    });
    return () => {
      cancelled = true;
    };
  }, [accountService, apply]);

  const reload = React.useCallback(() => {
    void accountService.getSecuritySummary().then(apply);
  }, [accountService, apply]);

  return { summary, failed, reload };
};
