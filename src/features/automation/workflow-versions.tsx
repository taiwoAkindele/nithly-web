// A workflow's Settings tab: what was published when, and what each version did.
import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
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
import type { ReplyAddress, WorkflowOptions, WorkflowVersion } from '@/api/contracts/contracts';
import { SettingsRow } from '@/app/settings-layout';
import { formatDateTime } from '@/components/dates';
import { personName } from '@/features/contacts/contact-words';
import type { VersionsView } from './automation-route';
import { actionLabels, actionsText } from './automation-words';

type Choices = { tags: WorkflowOptions['tags']; replyAddresses: readonly ReplyAddress[] };

/** The tags of one action by name, where this person may see them and they still exist. */
const tagsText = (tagIds: readonly string[], tags: Choices['tags']) => {
  const names = tagIds.flatMap((id) => tags?.find((tag) => tag.id === id)?.name ?? []);
  const others = tagIds.length - names.length;
  return [
    ...names,
    ...(others > 0
      ? [
          `${others.toLocaleString()} ${others === 1 ? 'tag' : 'tags'} ${tags ? 'deleted since' : 'you can’t see'}`,
        ]
      : []),
  ].join(', ');
};

const VersionDialog = ({
  version: { version, publishedAt, actions },
  tags,
  replyAddresses,
  onClose,
}: Choices & { version: WorkflowVersion; onClose: () => void }) => (
  <Dialog open onOpenChange={(open) => !open && onClose()}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Version {version.toLocaleString()}</DialogTitle>
        <DialogDescription>Published {formatDateTime(publishedAt)}.</DialogDescription>
      </DialogHeader>
      {actions.map((action) => (
        <section key={action.id} aria-label={actionLabels[action.type]} className="space-y-2">
          <h3 className="text-sm font-medium">{actionLabels[action.type]}</h3>
          <dl className="divide-y divide-divider border-y border-divider">
            {action.type === 'contact.add_tags' ? (
              <SettingsRow label="Tags">
                <span className="wrap-anywhere">{tagsText(action.tagIds, tags)}</span>
              </SettingsRow>
            ) : (
              <>
                <SettingsRow label="Sender name">
                  <span className="wrap-anywhere">
                    {action.fromName ?? 'Your workspace’s name'}
                  </span>
                </SettingsRow>
                <SettingsRow label="Subject">
                  <span className="wrap-anywhere">{action.subject}</span>
                </SettingsRow>
                <SettingsRow label="Message">
                  <p className="whitespace-pre-wrap wrap-anywhere">{action.message}</p>
                </SettingsRow>
                {action.link && (
                  <SettingsRow label="Link">
                    <span className="wrap-anywhere">
                      {action.link.label}: {action.link.url}
                    </span>
                  </SettingsRow>
                )}
                <SettingsRow label="Replies go to">
                  <span className="wrap-anywhere">
                    {action.replyToId === null
                      ? 'Nobody: people can’t reply'
                      : (replyAddresses.find(({ id }) => id === action.replyToId)?.email ??
                        'An address removed since')}
                  </span>
                </SettingsRow>
              </>
            )}
          </dl>
        </section>
      ))}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="secondary">Close</Button>
        </DialogClose>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

export const WorkflowVersions = ({
  view: result,
  ...choices
}: Choices & { view: VersionsView }) => {
  const { pathname } = useLocation();
  const [opened, setOpened] = useState<WorkflowVersion | null>(null);
  const page = result?.page ?? 1;
  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;
  const to = (number: number) => ({ pathname, search: `?tab=settings&versions=${number}` });
  return (
    <section aria-labelledby="workflow-versions" className="space-y-3">
      <h2 id="workflow-versions" className="text-lg font-semibold">
        Published versions
      </h2>
      <p className="text-sm text-muted-foreground">
        Each run follows the version that was published when its response arrived.
      </p>
      {!result && (
        <Alert variant="info" title="Versions can’t be shown right now">
          Reload the page to try again.
        </Alert>
      )}
      {result &&
        (result.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Not published yet.</p>
        ) : (
          <ul className="divide-y divide-divider rounded-xl border border-divider bg-surface text-sm">
            {result.items.map((version) => (
              <li
                key={version.version}
                className="flex items-start justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">Version {version.version.toLocaleString()}</span>
                    {version.current && <Badge variant="outline">Current</Badge>}
                  </p>
                  <p className="text-muted-foreground">
                    {actionsText(version.actions.map(({ type }) => type))}
                  </p>
                  <p className="text-xs text-muted-foreground wrap-anywhere">
                    {formatDateTime(version.publishedAt)}
                    {version.publishedBy && ` by ${personName(version.publishedBy)}`}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`View version ${version.version.toLocaleString()}`}
                  onClick={() => setOpened(version)}
                >
                  View
                </Button>
              </li>
            ))}
          </ul>
        ))}
      {pages > 1 && (
        <nav aria-label="Pages of versions" className="flex gap-4 text-sm">
          {page > 1 && (
            <Link to={to(page - 1)} preventScrollReset>
              Newer versions
            </Link>
          )}
          {page < pages && (
            <Link to={to(page + 1)} preventScrollReset>
              Older versions
            </Link>
          )}
        </nav>
      )}
      {opened && <VersionDialog {...choices} version={opened} onClose={() => setOpened(null)} />}
    </section>
  );
};
