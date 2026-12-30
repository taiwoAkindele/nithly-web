// The dialogs that create a campaign and change what it is: its details, goals and state.
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useFetcher, useNavigate } from 'react-router';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  campaignGoalMetric,
  campaignLimits,
  campaignObjective,
  type CampaignDetail,
  type CampaignGoal,
  type CampaignOptions,
} from '@/api/contracts/contracts';
import { RequestError } from '@/app/layout';
import { ChoiceField } from '@/features/contacts/contact-controls';
import { FormDialog, ownerChoices } from '@/features/contacts/contact-dialogs';
import { CheckField } from '@/features/forms/builder-controls';
import { useFeedback } from '@/hooks/use-feedback';
import { campaignRequest, type CampaignsResult } from './campaign-route';
import { campaignPath, goalName, metricLabels, objectiveLabels } from './campaign-words';

/** What the server said about a request's fields, until something is changed here. */
export const answeredFields = (fetcher: { state: string; data?: CampaignsResult | undefined }) =>
  fetcher.state === 'idle' ? (fetcher.data?.fields ?? {}) : {};

/* ------------------------------------------------------------------ details */

type Details = {
  name: string;
  description: string;
  objective: string;
  audience: string;
  ownerId: string;
  startsOn: string;
  endsOn: string;
};
const detailsOf = (campaign?: CampaignDetail): Details => ({
  name: campaign?.name ?? '',
  description: campaign?.description ?? '',
  objective: campaign?.objective ?? '',
  audience: campaign?.audience ?? '',
  ownerId: campaign?.owner?.id ?? '',
  startsOn: campaign?.startsOn ?? '',
  endsOn: campaign?.endsOn ?? '',
});
const detailsInput = ({ name, description, audience, ...details }: Details) => ({
  name: name.trim(),
  description,
  audience,
  objective: details.objective ? campaignObjective.parse(details.objective) : null,
  ownerId: details.ownerId || null,
  startsOn: details.startsOn || null,
  endsOn: details.endsOn || null,
});
const problemsOf = ({ name, startsOn, endsOn }: Details) => {
  const problems: Record<string, string> = {};
  if (!name.trim()) problems['name'] = 'Enter a name.';
  if (startsOn && endsOn && startsOn > endsOn) {
    problems['endsOn'] = 'The end date is before the start date.';
  }
  return problems;
};

const DetailFields = ({
  details,
  onChange,
  problems,
  pending,
  people,
}: {
  details: Details;
  onChange: (details: Details) => void;
  problems: Record<string, string>;
  pending: boolean;
  people: CampaignOptions['people'];
}) => {
  const set = (key: keyof Details) => (value: string) => onChange({ ...details, [key]: value });
  return (
    <>
      <Field label="Name" error={problems['name']}>
        {(control) => (
          <Input
            {...control}
            autoComplete="off"
            maxLength={campaignLimits.name}
            readOnly={pending}
            value={details.name}
            onChange={(event) => set('name')(event.target.value)}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Start date (optional)" error={problems['startsOn']}>
          {(control) => (
            <Input
              {...control}
              type="date"
              readOnly={pending}
              value={details.startsOn}
              onChange={(event) => set('startsOn')(event.target.value)}
            />
          )}
        </Field>
        <Field label="End date (optional)" error={problems['endsOn']}>
          {(control) => (
            <Input
              {...control}
              type="date"
              readOnly={pending}
              value={details.endsOn}
              onChange={(event) => set('endsOn')(event.target.value)}
            />
          )}
        </Field>
        <ChoiceField
          label="Objective"
          value={details.objective}
          disabled={pending}
          choices={[
            { value: '', label: 'Not set' },
            ...campaignObjective.options.map((value) => ({ value, label: objectiveLabels[value] })),
          ]}
          onChange={set('objective')}
        />
        <ChoiceField
          label="Owner"
          value={details.ownerId}
          disabled={pending}
          choices={ownerChoices(people)}
          error={problems['ownerId']}
          onChange={set('ownerId')}
        />
      </div>
      <Field label="Audience (optional)" hint="Who it’s for, not named people.">
        {(control) => (
          <Input
            {...control}
            autoComplete="off"
            maxLength={campaignLimits.audience}
            readOnly={pending}
            value={details.audience}
            onChange={(event) => set('audience')(event.target.value)}
          />
        )}
      </Field>
      <Field
        label="Description (optional)"
        hint="Everyone who can see campaigns reads this. Leave out personal details."
      >
        {(control) => (
          <Textarea
            {...control}
            maxLength={campaignLimits.description}
            readOnly={pending}
            value={details.description}
            onChange={(event) => set('description')(event.target.value)}
          />
        )}
      </Field>
    </>
  );
};

export const CreateCampaignDialog = ({
  orgId,
  people,
  onClose,
}: {
  orgId: string;
  people: CampaignOptions['people'];
  onClose: () => void;
}) => {
  const creating = useFetcher<CampaignsResult>();
  const navigate = useNavigate();
  const [details, setDetails] = useState(detailsOf);
  // Pressing Create twice, or trying again after a lost connection, creates it once.
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const [local, setLocal] = useState<Record<string, string> | null>(null);
  useFeedback(creating, {
    inlineErrors: true,
    onDone: () => {
      const created = creating.data?.created;
      if (created) void navigate(campaignPath(orgId, created));
    },
  });
  return (
    <FormDialog
      title="Create a campaign"
      description="It starts as a draft. You can change all of this later."
      submit="Create campaign"
      busyText="Creating…"
      fetcher={creating}
      onClose={onClose}
      onSubmit={() => {
        const problems = problemsOf(details);
        setLocal(problems);
        if (Object.keys(problems).length > 0) return;
        setLocal(null);
        void creating.submit(
          ...campaignRequest(orgId, {
            intent: 'create',
            input: { ...detailsInput(details), operationId },
          }),
        );
      }}
    >
      <DetailFields
        details={details}
        problems={local ?? answeredFields(creating)}
        pending={creating.state !== 'idle'}
        people={people}
        onChange={(next) => {
          setDetails(next);
          setLocal({});
          setOperationId(crypto.randomUUID());
        }}
      />
    </FormDialog>
  );
};

export const EditCampaignDialog = ({
  orgId,
  campaign,
  people,
  onClose,
}: {
  orgId: string;
  campaign: CampaignDetail;
  people: CampaignOptions['people'];
  onClose: () => void;
}) => {
  const saving = useFetcher<CampaignsResult>();
  const [details, setDetails] = useState(() => detailsOf(campaign));
  // The revision these fields were filled from: someone else's change since then is refused.
  const [revision] = useState(campaign.revision);
  const [local, setLocal] = useState<Record<string, string> | null>(null);
  useFeedback(saving, { inlineErrors: true, onDone: onClose });
  return (
    <FormDialog
      title="Edit details"
      description="Changing the name or dates never changes which results count, only what goals measure."
      submit="Save details"
      fetcher={saving}
      onClose={onClose}
      onSubmit={() => {
        const problems = problemsOf(details);
        setLocal(problems);
        if (Object.keys(problems).length > 0) return;
        setLocal(null);
        void saving.submit(
          ...campaignRequest(orgId, {
            intent: 'update',
            campaignId: campaign.id,
            input: { revision, ...detailsInput(details) },
          }),
        );
      }}
    >
      <DetailFields
        details={details}
        problems={local ?? answeredFields(saving)}
        pending={saving.state !== 'idle'}
        people={people}
        onChange={(next) => {
          setDetails(next);
          setLocal({});
        }}
      />
    </FormDialog>
  );
};

/* ------------------------------------------------------------------ goals */

type GoalDraft = { key: string; metric: CampaignGoal['metric']; target: string; label: string } & {
  formIds: string[];
};
const goalDraft = (goal?: CampaignGoal): GoalDraft => ({
  key: crypto.randomUUID(),
  metric: goal?.metric ?? 'conversions',
  target: goal ? String(goal.target) : '',
  label: goal?.label ?? '',
  formIds: goal?.formIds ?? [],
});
const targetOf = (text: string) => {
  const target = Number(text.replaceAll(/[\s,]/gu, ''));
  return Number.isInteger(target) && target >= 1 && target <= campaignLimits.goalTarget
    ? target
    : null;
};

export const GoalsDialog = ({
  orgId,
  campaign,
  forms,
  onClose,
}: {
  orgId: string;
  campaign: CampaignDetail;
  forms: CampaignOptions['forms'];
  onClose: () => void;
}) => {
  const saving = useFetcher<CampaignsResult>();
  const [goals, setGoals] = useState(() =>
    campaign.goals.length > 0 ? campaign.goals.map(goalDraft) : [goalDraft()],
  );
  const [revision] = useState(campaign.revision);
  const [checked, setChecked] = useState(false);
  const pending = saving.state !== 'idle';
  useFeedback(saving, { inlineErrors: true, onDone: onClose });
  const change = (key: string, next: Partial<GoalDraft>) =>
    setGoals((list) => list.map((goal) => (goal.key === key ? { ...goal, ...next } : goal)));
  return (
    <FormDialog
      title="Goals"
      description="Goals count the visit each response was sent in, over the campaign’s own dates."
      submit="Save goals"
      fetcher={saving}
      onClose={onClose}
      onSubmit={() => {
        setChecked(true);
        const input = goals.flatMap(({ metric, target, label, formIds }) => {
          const number = targetOf(target);
          return number === null
            ? []
            : [{ metric, target: number, label, formIds: metric === 'conversions' ? formIds : [] }];
        });
        if (input.length !== goals.length) return;
        void saving.submit(
          ...campaignRequest(orgId, {
            intent: 'update',
            campaignId: campaign.id,
            input: { revision, goals: input },
          }),
        );
      }}
    >
      {goals.map((goal, index) => (
        <fieldset
          key={goal.key}
          className="space-y-4 rounded-md border border-divider p-4"
          disabled={pending}
        >
          <legend className="px-1 text-sm font-semibold">Goal {index + 1}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <ChoiceField
              label="What to count"
              value={goal.metric}
              choices={campaignGoalMetric.options.map((value) => ({
                value,
                label: metricLabels[value],
              }))}
              onChange={(value) =>
                change(goal.key, { metric: campaignGoalMetric.parse(value), formIds: [] })
              }
            />
            <Field
              label="Target"
              error={
                checked && targetOf(goal.target) === null
                  ? 'Enter a whole number, 1 or more.'
                  : undefined
              }
            >
              {(control) => (
                <Input
                  {...control}
                  inputMode="numeric"
                  autoComplete="off"
                  value={goal.target}
                  onChange={(event) => change(goal.key, { target: event.target.value })}
                />
              )}
            </Field>
          </div>
          <Field label="Your name for it (optional)" hint="Such as Demo requests.">
            {(control) => (
              <Input
                {...control}
                autoComplete="off"
                maxLength={campaignLimits.goalLabel}
                value={goal.label}
                onChange={(event) => change(goal.key, { label: event.target.value })}
              />
            )}
          </Field>
          {goal.metric === 'conversions' && forms.length > 1 && (
            <fieldset className="space-y-2.5">
              <legend className="mb-1 text-sm font-medium">Only from these forms</legend>
              <p className="text-sm text-muted-foreground">Choose none to count every form.</p>
              <div className="max-h-40 space-y-2.5 overflow-y-auto py-0.5 pl-0.5">
                {forms.map((form) => (
                  <CheckField
                    key={form.id}
                    label={form.name}
                    checked={goal.formIds.includes(form.id)}
                    disabled={pending}
                    onChange={(chosen) =>
                      change(goal.key, {
                        formIds: chosen
                          ? [...goal.formIds, form.id]
                          : goal.formIds.filter((item) => item !== form.id),
                      })
                    }
                  />
                ))}
              </div>
            </fieldset>
          )}
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Remove goal ${index + 1}, ${goalName(goal)}`}
            onClick={() => setGoals((list) => list.filter(({ key }) => key !== goal.key))}
          >
            <Trash2 aria-hidden /> Remove goal
          </Button>
        </fieldset>
      ))}
      {goals.length === 0 && (
        <p className="text-sm text-muted-foreground">No goals. Save to remove them all.</p>
      )}
      {goals.length < campaignLimits.goals && (
        <Button
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={() => setGoals((list) => [...list, goalDraft()])}
        >
          <Plus aria-hidden /> Add a goal
        </Button>
      )}
    </FormDialog>
  );
};

/* ------------------------------------------------------------------ state */

const stateWords = {
  end: {
    title: (name: string) => `End ${name}?`,
    text: 'Its links and forms keep working, and anything they bring still counts. You can start it again later.',
    submit: 'End campaign',
    busy: 'Ending…',
  },
  archive: {
    title: (name: string) => `Archive ${name}?`,
    text: 'It leaves your list and can’t be changed until you restore it. Its links keep working and its results keep counting.',
    submit: 'Archive campaign',
    busy: 'Archiving…',
  },
} as const;

export const CampaignStateDialog = ({
  orgId,
  campaign,
  action,
  onClose,
}: {
  orgId: string;
  campaign: { id: string; name: string };
  action: keyof typeof stateWords;
  onClose: () => void;
}) => {
  const changing = useFetcher<CampaignsResult>();
  const pending = changing.state !== 'idle';
  useFeedback(changing, { inlineErrors: true, onDone: onClose });
  const words = stateWords[action];
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">
            {words.title(campaign.name)}
          </AlertDialogTitle>
          <AlertDialogDescription>{words.text}</AlertDialogDescription>
        </AlertDialogHeader>
        {!pending && changing.data?.error && <RequestError {...changing.data.error} />}
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              void changing.submit(
                ...campaignRequest(orgId, { intent: action, campaignId: campaign.id }),
              )
            }
          >
            {pending ? words.busy : words.submit}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
