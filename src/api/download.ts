import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useToast } from '@/components/ui/toast';
import { ApiFailure, downloadExport, requestFile } from '@/api/transport';
import type { ResponseExport } from '@/api/contracts/contracts';

/** Hands a file to the browser to save, then lets go of it. */
export const saveFile = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};

/** Saves a file once it arrives, and says so, or says why it failed. */
const useSave = () => {
  const notify = useToast();
  return async (file: Promise<{ blob: Blob; fileName: string }>) => {
    try {
      const { blob, fileName } = await file;
      saveFile(blob, fileName);
      notify({ title: 'Your download has started.', variant: 'success' });
      return true;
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
      return false;
    }
  };
};

/** Downloads a file the signed-in person can read directly, without leaving the page. */
export const useFileDownload = () => {
  const save = useSave();
  const [pending, setPending] = useState(false);
  return {
    pending,
    start: async (path: string) => {
      setPending(true);
      await save(requestFile(path, new AbortController().signal));
      setPending(false);
    },
  };
};

/**
 * Downloads by single-use code once a request returns one: the code is posted, never put in an
 * address, and the file is saved without leaving the page. Says so, or says why it failed.
 */
export const useExportDownload = (
  fetcher: { state: string; data?: { download?: ResponseExport | undefined } | undefined },
  { onDone }: { onDone?: () => void } = {},
) => {
  const save = useSave();
  const started = useRef<ResponseExport | undefined>(undefined);
  const download = useEffectEvent(async ({ ticket }: ResponseExport) => {
    if (await save(downloadExport(ticket, new AbortController().signal))) onDone?.();
  });
  useEffect(() => {
    const ticket = fetcher.data?.download;
    if (fetcher.state === 'idle' && ticket && started.current !== ticket) {
      started.current = ticket;
      void download(ticket);
    }
  }, [fetcher.data, fetcher.state]);
};
