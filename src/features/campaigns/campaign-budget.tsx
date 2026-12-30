// What a campaign may cost, what was spent, and each expense.
import { useState } from 'react';
import { Ellipsis, Plus, ReceiptText } from 'lucide-react';
import { useFetcher } from 'react-router';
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
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  amountLimit,
  campaignChannel,
  campaignLimits,
  type CampaignDetail,
  type CampaignExpense,
  type CampaignMoney,
  type Currency,
} from '@/api/contracts/contracts';
import { RequestError } from '@/app/layout';
import { SettingsRow, SettingsSection } from '@/app/settings-layout';
import { ChoiceField } from '@/features/contacts/contact-controls';
import { FormDialog } from '@/features/contacts/contact-dialogs';
import { personName } from '@/features/contacts/contact-words';
import { periodText } from '@/features/reports/report-period';
import { useFeedback } from '@/hooks/use-feedback';
import { amountText, currencyChoices, currencyOf, moneyText, readAmount } from '@/lib/money';
import { answeredFields } from './campaign-dialogs';
import { campaignRequest, type CampaignsResult, type TabOf } from './campaign-route';
import { channelChoices, channelLabel } from './campaign-words';
import type { useListAddress } from './use-list-address';

/** Today as a date field holds it, where the person is. */
const today = () => {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');
};

/** The currency amounts are in, asked for once when neither the campaign nor workspace has one. */
const useCurrency = (settled: Currency | null) => {
  const [chosen, setChosen] = useState('');
  return {
    currency: settled ?? (chosen ? currencyOf(chosen) : null),
    /** Sent only when it was asked for here. */
    sent: settled || !chosen ? {} : { currency: chosen },
    field: (error?: string) =>
      settled === null && (
        <ChoiceField
          label="Currency"
          value={chosen}
          choices={[{ value: '', label: 'Choose a currency' }, ...currencyChoices()]}
          hint="It can’t change once this campaign has an amount."
          error={error}
          onChange={setChosen}
        />
      ),
  };
};

const amountProblem = (text: string, currency: Currency | null, min: number) => {
  if (!currency) return 'Choose the currency first.';
  const amount = readAmount(text, currency.digits);
  if (amount === null) {
    return currency.digits === 0
      ? 'Enter a whole amount, such as 5000.'
      : `Enter an amount, such as ${amountText(500_000, currency.digits)}.`;
  }
  if (amount < min) return 'Enter an amount above zero.';
  return amount > amountLimit ? 'That amount is too large.' : null;
};

const AmountField = ({
  label,
  currency,
  value,
  onChange,
  error,
  pending,
  hint,
}: {
  label: string;
  currency: Currency | null;
  value: string;
  onChange: (value: string) => void;
  error: string | undefined;
  pending: boolean;
  hint?: string;
}) => (
  <Field
    label={currency ? `${label} (${currency.code})` : label}
    error={error}
    {...(hint && { hint })}
  >
    {(control) => (
      <Input
        {...control}
        inputMode="decimal"
        autoComplete="off"
        readOnly={pending}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    )}
  </Field>
);

const BudgetDialog = ({
  orgId,
  campaign,
  money,
  settled,
  onClose,
}: {
  orgId: string;
  campaign: CampaignDetail;
  money: CampaignMoney;
  settled: Currency | null;
  onClose: () => void;
}) => {
  const saving = useFetcher<CampaignsResult>();
  const { currency, sent, field } = useCurrency(settled);
  const [text, setText] = useState(
    money.budget !== null && settled ? amountText(money.budget, settled.digits) : '',
  );
  const [revision] = useState(campaign.revision);
  const [problem, setProblem] = useState<string | null>(null);
  const fields = answeredFields(saving);
  useFeedback(saving, { inlineErrors: true, onDone: onClose });
  return (
    <FormDialog
      title="Budget"
      description="What the whole campaign may cost. Leave it empty for no budget."
      submit="Save budget"
      fetcher={saving}
      onClose={onClose}
      onSubmit={() => {
        const cleared = !text.trim();
        const found = cleared ? null : amountProblem(text, currency, 0);
        setProblem(found);
        if (found) return;
        void saving.submit(
          ...campaignRequest(orgId, {
            intent: 'budget',
            campaignId: campaign.id,
            input: {
              revision,
              amount: cleared || !currency ? null : readAmount(text, currency.digits),
              ...(cleared ? {} : sent),
            },
          }),
        );
      }}
    >
      {field(fields['currency'])}
      <AmountField
        label="Budget"
        currency={currency}
        value={text}
        pending={saving.state !== 'idle'}
        error={problem ?? fields['amount']}
        onChange={(value) => {
          setText(value);
          setProblem(null);
        }}
      />
    </FormDialog>
  );
};

const ExpenseDialog = ({
  orgId,
  campaignId,
  settled,
  expense,
  onClose,
}: {
  orgId: string;
  campaignId: string;
  settled: Currency | null;
  /** The one being changed. */
  expense?: CampaignExpense;
  onClose: () => void;
}) => {
  const saving = useFetcher<CampaignsResult>();
  const { currency, sent, field } = useCurrency(settled);
  const [text, setText] = useState(
    expense && settled ? amountText(expense.amount, settled.digits) : '',
  );
  const [date, setDate] = useState(expense?.date ?? today);
  const [description, setDescription] = useState(expense?.description ?? '');
  const [channel, setChannel] = useState<string>(expense?.channel ?? '');
  const [operationId] = useState(() => crypto.randomUUID());
  const [local, setLocal] = useState<Record<string, string>>({});
  const problems = { ...answeredFields(saving), ...local };
  const pending = saving.state !== 'idle';
  useFeedback(saving, { inlineErrors: true, onDone: onClose });
  return (
    <FormDialog
      title={expense ? 'Change spending' : 'Record spending'}
      submit={expense ? 'Save spending' : 'Record spending'}
      fetcher={saving}
      onClose={onClose}
      onSubmit={() => {
        const problem = amountProblem(text, currency, 1);
        const found = {
          ...(problem && { amount: problem }),
          ...(!date && { date: 'Choose the date it was spent.' }),
        };
        setLocal(found);
        const amount = currency && readAmount(text, currency.digits);
        if (problem || !date || !amount) return;
        const input = {
          amount,
          date,
          description,
          channel: channel ? campaignChannel.parse(channel) : null,
        };
        void saving.submit(
          ...campaignRequest(
            orgId,
            expense
              ? { intent: 'update-expense', campaignId, expenseId: expense.id, input }
              : {
                  intent: 'add-expense',
                  campaignId,
                  input: { ...input, ...sent, operationId },
                },
          ),
        );
      }}
    >
      {field(problems['currency'])}
      <div className="grid gap-4 sm:grid-cols-2">
        <AmountField
          label="Amount"
          currency={currency}
          value={text}
          pending={pending}
          error={problems['amount']}
          onChange={(value) => {
            setText(value);
            setLocal({});
          }}
        />
        <Field label="Date" error={problems['date']}>
          {(control) => (
            <Input
              {...control}
              type="date"
              readOnly={pending}
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          )}
        </Field>
      </div>
      <ChoiceField
        label="Channel"
        value={channel}
        disabled={pending}
        choices={[{ value: '', label: 'Not for one channel' }, ...channelChoices]}
        onChange={setChannel}
      />
      <Field
        label="What it was for (optional)"
        hint="Such as Printing 200 flyers. Leave out personal details."
      >
        {(control) => (
          <Input
            {...control}
            autoComplete="off"
            maxLength={campaignLimits.expenseText}
            readOnly={pending}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        )}
      </Field>
    </FormDialog>
  );
};

const DeleteExpenseDialog = ({
  orgId,
  campaignId,
  amount,
  expense,
  onClose,
}: {
  orgId: string;
  campaignId: string;
  amount: string;
  expense: CampaignExpense;
  onClose: () => void;
}) => {
  const deleting = useFetcher<CampaignsResult>();
  const pending = deleting.state !== 'idle';
  useFeedback(deleting, { inlineErrors: true, onDone: onClose });
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this {amount} expense?</AlertDialogTitle>
          <AlertDialogDescription className="wrap-anywhere">
            {expense.description && `“${expense.description}”. `}It leaves the campaign’s spending
            and costs for good.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {!pending && deleting.data?.error && <RequestError {...deleting.data.error} />}
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              void deleting.submit(
                ...campaignRequest(orgId, {
                  intent: 'delete-expense',
                  campaignId,
                  expenseId: expense.id,
                }),
              )
            }
          >
            {pending ? 'Deleting…' : 'Delete expense'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

type OpenDialog =
  { kind: 'budget' | 'add' } | { kind: 'change' | 'delete'; expense: CampaignExpense };

export const CampaignBudget = ({
  orgId,
  campaign,
  workspaceCurrency,
  content: { result, error, paging },
  canManage,
  address: { busy, update, retry },
}: {
  orgId: string;
  campaign: CampaignDetail;
  workspaceCurrency: Currency | null;
  content: TabOf<'budget'>;
  canManage: boolean;
  address: ReturnType<typeof useListAddress>;
}) => {
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const close = () => setDialog(null);
  const money = result?.money ??
    campaign.money ?? { currency: null, budget: null, spent: 0, remaining: null };
  const settled = money.currency ?? workspaceCurrency;
  const read = (amount: number) => (settled ? moneyText(amount, settled) : String(amount));
  const add = canManage && (
    <Button size="sm" onClick={() => setDialog({ kind: 'add' })}>
      <Plus aria-hidden /> Record spending
    </Button>
  );
  const columns: DataTableColumn<CampaignExpense>[] = [
    {
      id: 'date',
      header: 'Date',
      rowHeader: true,
      cell: ({ date }) => periodText(date, date),
    },
    {
      id: 'amount',
      header: 'Amount',
      className: 'text-right tabular-nums whitespace-nowrap',
      cell: ({ amount }) => read(amount),
    },
    {
      id: 'description',
      header: 'For',
      cell: ({ description }) =>
        description ? (
          <span className="block max-w-68 truncate" title={description}>
            {description}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: 'channel',
      header: 'Channel',
      cell: ({ channel }) =>
        channel ? channelLabel(channel) : <span className="text-muted-foreground">—</span>,
    },
    {
      id: 'addedBy',
      header: 'Added by',
      cell: ({ addedBy }) => (
        <span className="block max-w-40 truncate text-muted-foreground">{personName(addedBy)}</span>
      ),
    },
  ];
  return (
    <div className="space-y-10">
      <SettingsSection id="campaign-budget" title="Budget">
        <SettingsRow
          label="Budget"
          action={
            canManage && (
              <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'budget' })}>
                {money.budget === null ? 'Set a budget' : 'Change budget'}
              </Button>
            )
          }
        >
          {money.budget === null ? (
            <span className="text-muted-foreground">Not set</span>
          ) : (
            <span className="font-medium tabular-nums">{read(money.budget)}</span>
          )}
        </SettingsRow>
        <SettingsRow label="Spent">
          <span className="font-medium tabular-nums">{read(money.spent)}</span>
          <p className="text-muted-foreground">All spending recorded, whatever its date.</p>
        </SettingsRow>
        {money.remaining !== null && (
          <SettingsRow label={money.remaining < 0 ? 'Over budget by' : 'Remaining'}>
            <span className="font-medium tabular-nums">{read(Math.abs(money.remaining))}</span>
          </SettingsRow>
        )}
      </SettingsSection>
      <section aria-labelledby="campaign-spending" className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="campaign-spending" className="text-lg font-semibold">
            Spending
          </h2>
          {(result?.total ?? 0) > 0 && add}
        </div>
        <DataTable
          label="Expenses"
          columns={columns}
          rows={result?.items ?? []}
          rowId={(row) => row.id}
          pagination={{
            page: result?.page ?? 1,
            pageSize: result?.pageSize ?? paging.pageSize,
            total: result?.total ?? 0,
            onPageChange: (page) => update({ page: String(page) }, false, false),
            onPageSizeChange: (pageSize) => update({ pageSize: String(pageSize) }),
          }}
          busy={busy}
          {...(error && { error: { message: error, onRetry: retry } })}
          {...(canManage && {
            actions: (row: CampaignExpense) => (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="size-9 px-0"
                    aria-label={`Actions for ${read(row.amount)}, ${periodText(row.date, row.date)}`}
                  >
                    <Ellipsis aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setDialog({ kind: 'change', expense: row })}>
                    Change
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => setDialog({ kind: 'delete', expense: row })}
                  >
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ),
          })}
          empty={
            <>
              <ReceiptText aria-hidden className="size-5 text-muted-foreground" />
              <p className="font-medium">
                Record what you spend, to see what each conversion and new contact costs.
              </p>
              {add && <div className="mt-2">{add}</div>}
            </>
          }
        />
      </section>
      {dialog?.kind === 'budget' && (
        <BudgetDialog
          orgId={orgId}
          campaign={campaign}
          money={money}
          settled={settled}
          onClose={close}
        />
      )}
      {dialog?.kind === 'add' && (
        <ExpenseDialog orgId={orgId} campaignId={campaign.id} settled={settled} onClose={close} />
      )}
      {dialog?.kind === 'change' && (
        <ExpenseDialog
          orgId={orgId}
          campaignId={campaign.id}
          settled={settled}
          expense={dialog.expense}
          onClose={close}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteExpenseDialog
          orgId={orgId}
          campaignId={campaign.id}
          amount={read(dialog.expense.amount)}
          expense={dialog.expense}
          onClose={close}
        />
      )}
    </div>
  );
};
