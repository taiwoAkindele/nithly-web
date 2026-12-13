import { recordLabels, type RecordSummary } from './model';

export const RecordChoice = ({
  record,
  checked,
  disabled,
  context,
  onChange,
}: {
  record: Pick<RecordSummary, 'name' | 'presentation'>;
  checked: boolean;
  disabled?: boolean | undefined;
  context?: string;
  onChange: (selected: boolean) => void;
}) => (
  <label className="group flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-hover has-checked:bg-hover">
    <input
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
      className="size-4 shrink-0 accent-primary"
    />
    <span className="min-w-0 flex-1 wrap-anywhere">
      <span className="block">{record.name}</span>
      {context && (
        <span className="block text-sm text-muted-foreground group-hover:text-foreground group-has-checked:text-foreground">
          {context}
        </span>
      )}
    </span>
    <span className="max-w-28 text-right text-sm text-muted-foreground group-hover:text-foreground group-has-checked:text-foreground">
      {recordLabels[record.presentation]}
    </span>
  </label>
);
