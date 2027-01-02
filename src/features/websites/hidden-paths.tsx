// Parts of page addresses that a website's owners don't want recorded.
import { useRef, useState } from 'react';
import { useFetcher } from 'react-router';
import type { HiddenPathsChange } from '@/api/contracts/contracts';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useFeedback, type FormResult } from './website-shared';

const Pages = ({ pages }: { pages: readonly string[] }) => (
  <ul className="list-disc pl-5">
    {pages.map((page) => (
      <li key={page} className="wrap-anywhere">
        {page}
      </li>
    ))}
  </ul>
);

/** What hiding it would do, and the button that does it. */
const Preview = ({
  found: { path, hiddenPaths, recentPages, campaignPages },
  onDone,
}: {
  found: HiddenPathsChange;
  onDone: () => void;
}) => {
  const adding = useFetcher<FormResult>();
  useFeedback(adding, { onDone });
  const already = hiddenPaths.some((own) => own.toLowerCase() === path.toLowerCase());
  return (
    <div role="status" className="space-y-3 rounded-xl border border-divider px-4 py-3">
      <p>
        <span className="font-medium wrap-anywhere">{path}</span>{' '}
        {already
          ? 'is hidden already.'
          : 'stays, and whatever comes after it is recorded as “:id”.'}
      </p>
      {!already && (
        <>
          {recentPages.length > 0 ? (
            <div>
              <p>From the last 20 events, this would have hidden the end of:</p>
              <Pages pages={recentPages} />
            </div>
          ) : (
            <p>None of the last 20 events has a page that this would hide.</p>
          )}
          {campaignPages.length > 0 && (
            <Alert variant="warning" title="Campaigns use pages that this hides">
              <p>They stay on their campaigns, and count no new visits:</p>
              <Pages pages={campaignPages} />
            </Alert>
          )}
          <adding.Form method="post">
            <input type="hidden" name="intent" value="hidden-path" />
            <input type="hidden" name="action" value="add" />
            <input type="hidden" name="path" value={path} />
            <Button type="submit" size="sm" disabled={adding.state !== 'idle'}>
              {adding.state === 'idle' ? 'Hide from now on' : 'Saving…'}
            </Button>
          </adding.Form>
          {adding.data?.fields?.path && (
            <p role="alert" className="font-medium text-destructive">
              {adding.data.fields.path}
            </p>
          )}
        </>
      )}
    </div>
  );
};

const HiddenPath = ({ path, canChange }: { path: string; canChange: boolean }) => {
  const removing = useFetcher<FormResult>();
  useFeedback(removing);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-2">
      <span className="min-w-0 wrap-anywhere">{path}</span>
      {canChange && (
        <removing.Form method="post">
          <input type="hidden" name="intent" value="hidden-path" />
          <input type="hidden" name="action" value="remove" />
          <input type="hidden" name="path" value={path} />
          <Button type="submit" size="sm" variant="secondary" disabled={removing.state !== 'idle'}>
            Remove
            <span className="sr-only">: {path}</span>
          </Button>
        </removing.Form>
      )}
    </li>
  );
};

/**
 * For addresses that name people in a way Nithly can't recognise, such as `/staff/ada-obi`. A
 * rule is looked at before it is added: it can't be undone for the visits that come meanwhile.
 */
export const HiddenPaths = ({
  paths,
  canChange,
}: {
  paths: readonly string[];
  canChange: boolean;
}) => {
  const checking = useFetcher<FormResult>();
  useFeedback(checking);
  const input = useRef<HTMLInputElement>(null);
  const [path, setPath] = useState('');
  /** What was checked last, until the text changes or it is added. */
  const [dismissed, setDismissed] = useState<FormResult | undefined>(undefined);
  const result =
    checking.state === 'idle' && checking.data !== dismissed ? checking.data : undefined;
  return (
    <div className="space-y-3">
      <p>
        Nithly hides emails, numbers and codes in page addresses by itself. If some of your
        addresses hold names, such as /staff/ada-obi, hide what comes after /staff here.
      </p>
      {paths.length > 0 && (
        <ul
          aria-label="Hidden after"
          className="divide-y divide-divider rounded-xl border border-divider"
        >
          {paths.map((own) => (
            <HiddenPath key={own} path={own} canChange={canChange} />
          ))}
        </ul>
      )}
      {canChange ? (
        <>
          <checking.Form method="post" className="space-y-3">
            <input type="hidden" name="intent" value="hidden-path" />
            <input type="hidden" name="action" value="check" />
            <Field
              label="Hide what comes after"
              hint="The beginning of an address on your website, such as /staff."
              error={result?.fields?.path}
            >
              {(control) => (
                <Input
                  {...control}
                  ref={input}
                  name="path"
                  autoCapitalize="none"
                  autoComplete="off"
                  spellCheck={false}
                  required
                  maxLength={200}
                  readOnly={checking.state !== 'idle'}
                  value={path}
                  onChange={(event) => {
                    setPath(event.target.value);
                    setDismissed(checking.data);
                  }}
                />
              )}
            </Field>
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              disabled={checking.state !== 'idle'}
            >
              {checking.state === 'idle' ? 'Preview' : 'Checking…'}
            </Button>
          </checking.Form>
          {result?.hidden && (
            <Preview
              found={result.hidden}
              onDone={() => {
                setPath('');
                setDismissed(checking.data);
                input.current?.focus();
              }}
            />
          )}
        </>
      ) : (
        <p className="text-muted-foreground">
          An owner or administrator can change what is hidden.
        </p>
      )}
      <p className="text-muted-foreground">
        This applies to visits from now on. Addresses recorded earlier stay as they are until their
        retention period ends; to have them cleaned sooner, ask Nithly’s support.
      </p>
    </div>
  );
};
