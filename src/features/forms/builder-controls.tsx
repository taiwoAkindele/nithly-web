// Small controls the question and privacy editors share.
import { useId, useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export const selectClass = 'h-(--control-min-height) w-full border-input text-base';

/** A whole-number input that keeps what is typed and reports a number, or nothing. */
export const NumberField = ({
  label,
  value,
  onChange,
  disabled,
  integer = true,
  hint,
}: {
  label: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  disabled: boolean;
  integer?: boolean;
  hint?: string;
}) => {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  return (
    <Field label={label} {...(hint && { hint })}>
      {(control) => (
        <Input
          {...control}
          inputMode={integer ? 'numeric' : 'decimal'}
          value={text}
          disabled={disabled}
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            const parsed = Number(next);
            onChange(
              next.trim() === '' ||
                !Number.isFinite(parsed) ||
                (integer && !Number.isInteger(parsed))
                ? undefined
                : parsed,
            );
          }}
        />
      )}
    </Field>
  );
};

export const CheckField = ({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled: boolean;
}) => {
  const checkId = useId();
  return (
    <div className="flex items-center gap-3">
      <Checkbox
        id={checkId}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onChange(next === true)}
      />
      <Label htmlFor={checkId} className="font-normal">
        {label}
      </Label>
    </div>
  );
};

export const panel = 'space-y-4 rounded-md border border-divider bg-surface p-4 sm:p-5';
