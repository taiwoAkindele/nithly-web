// The list's filter panel and columns menu.
import { useState } from 'react';
import { Columns3, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import {
  contactStatuses,
  type ContactFilters,
  type ContactOptions,
} from '@/api/contracts/contracts';
import { CheckField } from '@/features/forms/builder-controls';
import { channelText } from '@/lib/channels';
import { ChoiceField, TagPicker } from './contact-controls';
import {
  allColumns,
  defaultColumns,
  filterCount,
  readFilters,
  type ContactColumn,
} from './contact-query';
import {
  columnLabels,
  marketingLabels,
  originLabels,
  personName,
  statusLabels,
} from './contact-words';

const any = { value: '', label: 'Any' };
const choicesOf = (labels: Readonly<Record<string, string>>) => [
  any,
  ...Object.entries(labels).map(([value, label]) => ({ value, label })),
];
const named = (items: readonly { id: string; name: string }[]) => [
  any,
  ...items.map(({ id, name }) => ({ value: id, label: name })),
];
const within = [
  { value: '1', label: 'Last 24 hours' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: '365', label: 'Last 12 months' },
];
const without = [
  { value: '30', label: 'For 30 days' },
  { value: '90', label: 'For 90 days' },
  { value: '180', label: 'For 6 months' },
  { value: '365', label: 'For 12 months' },
];
/** A saved view can hold a number of days the lists above don't offer. */
const days = (choices: typeof within, value: number | undefined) => [
  any,
  ...choices,
  ...(value !== undefined && !choices.some((choice) => choice.value === String(value))
    ? [{ value: String(value), label: `${value.toLocaleString()} days` }]
    : []),
];

const FilterFields = ({
  orgId,
  options,
  filters,
  onChange,
}: {
  orgId: string;
  options: ContactOptions;
  filters: ContactFilters;
  onChange: (filters: ContactFilters) => void;
}) => {
  const { status = [], tagIds = [], ...rest } = filters;
  /** Sets one filter from a control's text; empty removes it. The address' own rules apply. */
  const set = (name: string, key: keyof ContactFilters) => (value: string) => {
    const kept = { ...filters };
    delete kept[key];
    onChange(value ? { ...kept, ...readFilters(new URLSearchParams({ [name]: value })) } : kept);
  };
  return (
    <div className="space-y-5">
      <fieldset className="space-y-2.5">
        <legend className="mb-2 text-sm font-medium">Status</legend>
        {contactStatuses.map((value) => (
          <CheckField
            key={value}
            label={statusLabels[value]}
            checked={status.includes(value)}
            disabled={false}
            onChange={(checked) =>
              set(
                'status',
                'status',
              )(
                contactStatuses
                  .filter((item) => (item === value ? checked : status.includes(item)))
                  .join(','),
              )
            }
          />
        ))}
      </fieldset>
      <ChoiceField
        label="Owner"
        value={rest.owner ?? ''}
        choices={[
          any,
          { value: 'me', label: 'Me' },
          { value: 'none', label: 'Nobody' },
          ...options.people.map((person) => ({ value: person.id, label: personName(person) })),
        ]}
        onChange={set('owner', 'owner')}
      />
      {options.tags.length > 0 && (
        <TagPicker
          orgId={orgId}
          label="Has every one of these tags"
          tags={options.tags}
          selected={tagIds}
          max={20}
          onChange={(next) => set('tags', 'tagIds')(next.join(','))}
        />
      )}
      <ChoiceField
        label="Form"
        value={rest.formId ?? ''}
        choices={named(options.forms)}
        onChange={set('form', 'formId')}
      />
      <ChoiceField
        label="Website"
        value={rest.websiteId ?? ''}
        choices={named(options.websites)}
        onChange={set('website', 'websiteId')}
      />
      <ChoiceField
        label="How they were added"
        value={rest.origin ?? ''}
        choices={choicesOf(originLabels)}
        onChange={set('origin', 'origin')}
      />
      <ChoiceField
        label="Original source"
        value={rest.originalChannel ?? ''}
        choices={choicesOf(channelText)}
        onChange={set('original', 'originalChannel')}
      />
      <ChoiceField
        label="Latest source"
        value={rest.latestChannel ?? ''}
        choices={choicesOf(channelText)}
        onChange={set('latest', 'latestChannel')}
      />
      <Field label="Campaign" hint="The whole name, as your links carry it.">
        {(control) => (
          <Input
            {...control}
            autoComplete="off"
            maxLength={100}
            value={rest.campaign ?? ''}
            onChange={(event) => {
              const kept = { ...filters };
              delete kept.campaign;
              // Kept as typed until it is applied, so a space can be typed.
              onChange(event.target.value ? { ...kept, campaign: event.target.value } : kept);
            }}
          />
        )}
      </Field>
      <ChoiceField
        label="Marketing"
        value={rest.marketing ?? ''}
        choices={choicesOf(marketingLabels)}
        onChange={set('marketing', 'marketing')}
      />
      <ChoiceField
        label="Added"
        value={String(rest.createdWithinDays ?? '')}
        choices={days(within, rest.createdWithinDays)}
        onChange={set('created', 'createdWithinDays')}
      />
      <ChoiceField
        label="Active"
        value={String(rest.activeWithinDays ?? '')}
        choices={days(within, rest.activeWithinDays)}
        onChange={set('active', 'activeWithinDays')}
      />
      <ChoiceField
        label="No activity"
        value={String(rest.inactiveForDays ?? '')}
        choices={days(without, rest.inactiveForDays)}
        onChange={set('inactive', 'inactiveForDays')}
      />
    </div>
  );
};

/** Filters open in a panel and apply together, so each choice doesn't reload the list. */
export const FilterPanel = ({
  orgId,
  options,
  filters,
  onApply,
}: {
  orgId: string;
  options: ContactOptions;
  filters: ContactFilters;
  onApply: (filters: ContactFilters) => void;
}) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(filters);
  const count = filterCount(filters);
  const apply = (next: ContactFilters) => {
    setOpen(false);
    const campaign = next.campaign?.trim();
    const applied = { ...next };
    delete applied.campaign;
    onApply(campaign ? { ...applied, campaign } : applied);
  };
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(filters);
        setOpen(next);
      }}
    >
      <SheetTrigger asChild>
        <Button size="sm" variant="secondary">
          <SlidersHorizontal aria-hidden /> Filters
          {count > 0 && (
            <span>
              <span aria-hidden>· </span>
              {count}
              <span className="sr-only"> in use</span>
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent side="right" closeLabel="Close filters" className="sm:w-96">
        <div className="space-y-1 pr-10">
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription>Contacts must match every filter you set.</SheetDescription>
        </div>
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            apply(draft);
          }}
        >
          <FilterFields orgId={orgId} options={options} filters={draft} onChange={setDraft} />
          <div className="sticky -bottom-4 -mx-4 -mb-4 flex justify-end gap-2 border-t border-divider bg-surface p-4">
            <Button
              variant="secondary"
              disabled={filterCount(draft) === 0}
              onClick={() => apply({})}
            >
              Clear filters
            </Button>
            <Button type="submit">Show contacts</Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
};

export const ColumnsMenu = ({
  columns,
  onChange,
}: {
  columns: readonly ContactColumn[];
  onChange: (columns: ContactColumn[]) => void;
}) => (
  // Not modal: the page behind stays reachable, rather than hidden with its controls still in it.
  <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild>
      <Button size="sm" variant="secondary">
        <Columns3 aria-hidden /> Columns
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="max-h-[min(28rem,60dvh)]">
      <DropdownMenuLabel>Show beside the name</DropdownMenuLabel>
      {allColumns.map((column) => (
        <DropdownMenuCheckboxItem
          key={column}
          checked={columns.includes(column)}
          // The menu stays open, to choose several.
          onSelect={(event) => event.preventDefault()}
          onCheckedChange={(checked) =>
            onChange(
              allColumns.filter((item) => (item === column ? checked : columns.includes(item))),
            )
          }
        >
          {columnLabels[column]}
        </DropdownMenuCheckboxItem>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => onChange(defaultColumns)}>
        Use the usual columns
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);
