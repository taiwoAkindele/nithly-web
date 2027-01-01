// What the websites directory, the website page and its domain section share.
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useFetcher } from 'react-router';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { ApiFailure, formFailure } from '@/api/transport';
import {
  id,
  type HiddenPathsChange,
  type VerificationResult,
  type Website,
} from '@/api/contracts/contracts';
import { normalizeHostname } from '@/api/contracts/hostname';
import { RequestError } from '@/app/layout';
import type { manageWebsite } from './website-page';

export const routeIds = (params: { orgId?: string; websiteId?: string }) => {
  const orgId = id.safeParse(params.orgId);
  if (!orgId.success) throw new Response(null, { status: 404 });
  const websiteId = params.websiteId === undefined ? undefined : id.safeParse(params.websiteId);
  if (websiteId && !websiteId.success) throw new Response(null, { status: 404 });
  return { orgId: orgId.data, websiteId: websiteId?.data };
};

const dateFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
export const formatDate = (value: string) => (
  <time dateTime={value}>{dateFormat.format(new Date(value))}</time>
);

export type FormResult = {
  notice?: string;
  error?: ReturnType<typeof formFailure>;
  fields?: Record<string, string>;
  check?: VerificationResult;
  /** What hiding part of the website's addresses would do. */
  hidden?: HiddenPathsChange;
};

/** A failure from the server, with any field messages kept beside the field they belong to. */
export const failure = (error: unknown): FormResult => {
  if (error instanceof ApiFailure && error.status === 422 && error.fields) {
    return { fields: error.fields };
  }
  return { error: formFailure(error) };
};

/** The domain preview under a domain field: what the server will store. */
export const DomainPreview = ({ value }: { value: string }) => {
  if (!value.trim()) return 'Your website’s domain, such as shop.example.com.';
  const preview = normalizeHostname(value, { allowReserved: true });
  if (!preview.ok) return 'Enter a domain such as shop.example.com.';
  return (
    <>
      We’ll use <span className="font-medium text-foreground">{preview.hostname}</span>.
      {preview.discarded && ' The page path is ignored.'}
    </>
  );
};

export const archiveDescription =
  'Archiving pauses changes and stops responses. It permanently revokes all API keys. If you restore the website, create new keys for your integrations. The domain stays with this workspace unless you release it.';

/**
 * Shows a form's notice once as a toast and runs onDone. Errors are toasts too, unless the form
 * shows them inline (dialogs do).
 */
export const useFeedback = (
  fetcher: { state: string; data?: FormResult | undefined },
  { onDone, inlineErrors = false }: { onDone?: () => void; inlineErrors?: boolean } = {},
) => {
  const notify = useToast();
  const handled = useRef<FormResult | undefined>(undefined);
  const report = useEffectEvent((feedback: FormResult) => {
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

export const EditDialog = ({
  open,
  onOpenChange,
  title,
  description,
  intent,
  website,
  field,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  intent: 'rename' | 'domain';
  website: Website;
  field: 'name' | 'domain';
}) => {
  const editing = useFetcher<typeof manageWebsite>();
  const pending = editing.state !== 'idle';
  const result = editing.data;
  const [domain, setDomain] = useState('');
  useFeedback(editing, { onDone: () => onOpenChange(false), inlineErrors: true });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <editing.Form method="post" className="space-y-4">
          {result?.error && <RequestError {...result.error} />}
          <input type="hidden" name="intent" value={intent} />
          <input type="hidden" name="revision" value={website.revision} />
          {field === 'name' ? (
            <Field label="Website name" error={result?.fields?.name}>
              {(control) => (
                <Input
                  {...control}
                  name="name"
                  defaultValue={website.name}
                  required
                  minLength={2}
                  maxLength={80}
                  readOnly={pending}
                  autoFocus
                />
              )}
            </Field>
          ) : (
            <Field
              label="Domain"
              hint={<DomainPreview value={domain} />}
              error={result?.fields?.domain}
            >
              {(control) => (
                <Input
                  {...control}
                  name="domain"
                  inputMode="url"
                  autoComplete="url"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  maxLength={2048}
                  readOnly={pending}
                  autoFocus
                  value={domain}
                  onChange={(event) => setDomain(event.target.value)}
                />
              )}
            </Field>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </editing.Form>
      </DialogContent>
    </Dialog>
  );
};

export type Permissions = { update: boolean; verify: boolean; lifecycle: boolean };
