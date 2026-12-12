import { Field } from '@/components/ui/field';
import { useVaultData } from '@/vault/vault-data';

export const PreparationVaultField = ({
  value,
  onChange,
  locked = false,
}: {
  value: string;
  onChange: (vaultId: string) => void;
  locked?: boolean;
}) => {
  const { vaults = [] } = useVaultData();
  return (
    <Field label="Vault" hint={locked && 'Remove the selected records to choose another vault.'}>
      {(control) => (
        <select
          {...control}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="min-h-11 w-full rounded-md border border-input bg-surface px-3"
          required
          disabled={locked}
        >
          {vaults.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
};
