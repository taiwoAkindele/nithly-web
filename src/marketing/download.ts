import { useEffect, useEffectEvent, useRef } from 'react';
import { useToast } from '@/components/ui/toast';
import { ApiFailure, marketingApi } from './api';
import type { ResponseExport } from './contracts';

/** Hands a file to the browser to save, then lets go of it. */
const saveFile = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};

/**
 * Downloads by single-use code once a request returns one: the code is posted, never put in an
 * address, and the file is saved without leaving the page. Says so, or says why it failed.
 */
export const useExportDownload = (
  fetcher: { state: string; data?: { download?: ResponseExport | undefined } | undefined },
  { onDone }: { onDone?: () => void } = {},
) => {
  const notify = useToast();
  const started = useRef<ResponseExport | undefined>(undefined);
  const download = useEffectEvent(async (ticket: ResponseExport) => {
    try {
      const { blob, fileName } = await marketingApi.downloadExport(
        ticket.ticket,
        new AbortController().signal,
      );
      saveFile(blob, fileName);
      notify({ title: 'Your download has started.', variant: 'success' });
      onDone?.();
    } catch (error) {
      const failure =
        error instanceof ApiFailure
          ? error
          : new ApiFailure(503, 'The download didn’t start. Try again.');
      notify({
        title: failure.message,
        variant: 'danger',
        ...(failure.requestId && { description: `Request ID ${failure.requestId}` }),
      });
    }
  });
  useEffect(() => {
    const ticket = fetcher.data?.download;
    if (fetcher.state === 'idle' && ticket && started.current !== ticket) {
      started.current = ticket;
      void download(ticket);
    }
  }, [fetcher.data, fetcher.state]);
};
