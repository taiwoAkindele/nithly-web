import { useEffect, useEffectEvent, useRef } from 'react';
import { useToast } from '@/components/ui/toast';

type Feedback = {
  notice?: string | undefined;
  error?: { message: string; requestId: string | undefined } | undefined;
};

/** Shows a request's notice and errors once, as toasts, and runs onDone after a notice. */
export const useFeedback = <Result extends Feedback>(
  fetcher: { state: string; data?: Result | undefined },
  { onDone, inlineErrors = false }: { onDone?: () => void; inlineErrors?: boolean } = {},
) => {
  const notify = useToast();
  const handled = useRef<Result | undefined>(undefined);
  const report = useEffectEvent((feedback: Result) => {
    if (feedback.notice) {
      notify({ title: feedback.notice, variant: 'success' });
      onDone?.();
    }
    if (feedback.error && !inlineErrors) {
      notify({
        title: feedback.error.message,
        variant: 'danger',
        ...(feedback.error.requestId && { description: `Request ID ${feedback.error.requestId}` }),
      });
    }
  });
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data && handled.current !== fetcher.data) {
      handled.current = fetcher.data;
      report(fetcher.data);
    }
  }, [fetcher.data, fetcher.state]);
};
