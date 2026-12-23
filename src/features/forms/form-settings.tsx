// A form's Settings tab: privacy, team notifications, details and published versions.
import { Link, type useFetcher } from 'react-router';
import { Button } from '@/components/ui/button';
import type { FormDetail, FormDraftInput, FormNotifications } from '@/api/contracts/contracts';
import { SettingsRow, SettingsSection } from '@/app/settings-layout';
import { StatusBadge } from '@/components/status-badge';
import { PrivacyEditor, lawfulBasisLabels } from './privacy-editor';
import { FormNotificationsSection } from './form-notifications';
import type { manageForm } from './form-route';
import { formatDate } from './forms';

export const FormSettings = ({
  form,
  organization,
  draft,
  setDraft,
  editable,
  notifications,
  notifying,
  setRenaming,
}: {
  form: FormDetail;
  organization: { id: string };
  draft: FormDraftInput;
  setDraft: (draft: FormDraftInput) => void;
  editable: boolean;
  notifications: FormNotifications;
  notifying: ReturnType<typeof useFetcher<typeof manageForm>>;
  setRenaming: (renaming: boolean) => void;
}) => (
  <div className="space-y-10">
    {editable ? (
      <section aria-labelledby="form-privacy" className="space-y-3">
        <h2 id="form-privacy" className="text-lg font-semibold">
          Privacy
        </h2>
        <PrivacyEditor draft={draft} onChange={setDraft} disabled={false} />
      </section>
    ) : (
      <SettingsSection id="form-privacy" title="Privacy">
        {[
          ['Purpose', draft.privacy.purpose || 'Not set'],
          [
            'Lawful basis',
            draft.privacy.lawfulBasis ? lawfulBasisLabels[draft.privacy.lawfulBasis] : 'Not set',
          ],
          ['Privacy notice', draft.privacy.notice || 'Not set'],
          [
            'Keep responses for',
            draft.privacy.retentionDays === null
              ? 'Workspace default'
              : `${draft.privacy.retentionDays.toLocaleString()} days`,
          ],
          ['Marketing consent', draft.privacy.marketingConsent ? 'Asked' : 'Not asked'],
        ].map(([label = '', value]) => (
          <SettingsRow key={label} label={label}>
            <span className="whitespace-pre-line">{value}</span>
          </SettingsRow>
        ))}
      </SettingsSection>
    )}
    <FormNotificationsSection
      key={`${notifications.revision}:${notifications.recipients.join()}`}
      notifications={notifications}
      editable={editable}
      pending={notifying.state !== 'idle'}
      error={notifying.state === 'idle' ? notifying.data?.fields?.['userIds'] : undefined}
      onSave={(userIds) =>
        void notifying.submit(
          { intent: 'notifications', revision: notifications.revision, userIds },
          { method: 'post', encType: 'application/json' },
        )
      }
    />
    <SettingsSection id="form-details" title="Details">
      <SettingsRow
        label="Name"
        action={
          editable && (
            <Button size="sm" variant="secondary" onClick={() => setRenaming(true)}>
              Rename
            </Button>
          )
        }
      >
        <span className="font-medium wrap-anywhere">{form.name}</span>
      </SettingsRow>
      <SettingsRow label="Website">
        <Link to={`/organizations/${organization.id}/websites/${form.website.id}`}>
          {form.website.name}
        </Link>
      </SettingsRow>
      <SettingsRow label="Status">
        <StatusBadge status={form.status} />
        {form.archivedAt && (
          <span className="text-muted-foreground"> since {formatDate(form.archivedAt)}</span>
        )}
      </SettingsRow>
      <SettingsRow label="Created">{formatDate(form.createdAt)}</SettingsRow>
    </SettingsSection>
    <section aria-labelledby="form-versions" className="space-y-3">
      <h2 id="form-versions" className="text-lg font-semibold">
        Versions
      </h2>
      {form.versions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nothing is published yet. Each time you publish, a new version is kept here and never
          changes.
        </p>
      ) : (
        <ul className="divide-y divide-divider rounded-md border border-divider bg-surface text-sm">
          {form.versions.map((version) => (
            <li
              key={version.id}
              className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3"
            >
              <span className="font-medium">
                Version {version.version.toLocaleString()}
                {version.retiredAt === null && (
                  <span className="font-normal text-muted-foreground"> · Current</span>
                )}
              </span>
              <span className="text-muted-foreground">
                Published {formatDate(version.publishedAt)}
                {version.publishedBy &&
                  ` by ${version.publishedBy.name ?? version.publishedBy.email}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  </div>
);
