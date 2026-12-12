import * as React from 'react';
import { Alert } from '@/components/ui/alert';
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
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/toast';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useConnectedRecords } from '@/records/connected-records';
import {
  credentialRef,
  linkIncludes,
  packetIncludes,
  recordKey,
  relatedRef,
  type RecordRef,
} from '@/records/model';
import type { VaultItem } from '@/vault/item-service';
import { useVaultData, vaultNameError } from '@/vault/vault-data';
import { MAX_VAULT_NAME_LENGTH, type Vault, type VaultError } from '@/vault/vault-service';
import { BusyButton, readField, useFocusFirstError, type FieldErrors } from '../auth/form-parts';

const vaultErrorMessages: Record<VaultError, string> = {
  not_found: 'This vault no longer exists. It may have been deleted on another device.',
  last_vault: 'You always keep at least one vault, so this one can’t be deleted.',
  unavailable: 'Nithly can’t be reached right now. Try again in a moment.',
};

const itemsLabel = (count: number) => `${count} ${count === 1 ? 'item' : 'items'}`;
const peopleLabel = (count: number) => `${count} ${count === 1 ? 'person' : 'people'}`;

const VaultNameForm = ({
  vault,
  close,
  onSaved,
}: {
  vault: Vault | undefined;
  close: () => void;
  onSaved?: (vault: Vault) => void;
}) => {
  const notify = useToast();
  const { vaults = [], createVault, renameVault } = useVaultData();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [error, setError] = React.useState<VaultError>();
  const [busy, setBusy] = React.useState(false);
  useFocusFirstError(formRef, errors);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = readField(event.currentTarget, 'vaultName').trim();
    const nameError = vaultNameError(name, vaults, MAX_VAULT_NAME_LENGTH, vault?.id);

    setErrors(nameError ? { vaultName: nameError } : {});
    if (nameError) return;

    setError(undefined);
    setBusy(true);
    const result = vault ? await renameVault(vault.id, name) : await createVault(name);
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }
    notify({
      title: vault ? `Renamed to “${result.value.name}”` : `“${result.value.name}” created`,
      variant: 'success',
    });
    close();
    onSaved?.(result.value);
  };

  return (
    <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-4">
      {error && (
        <Alert title="Not saved" variant="danger">
          {vaultErrorMessages[error]}
        </Alert>
      )}
      <Field
        label="Name"
        hint={`Up to ${MAX_VAULT_NAME_LENGTH} characters.`}
        error={errors['vaultName']}
      >
        {(control) => (
          <Input
            name="vaultName"
            defaultValue={vault?.name ?? ''}
            placeholder="e.g. Home"
            autoComplete="off"
            {...control}
          />
        )}
      </Field>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="secondary">Cancel</Button>
        </DialogClose>
        <BusyButton type="submit" busy={busy} busyLabel="Saving…">
          {vault ? 'Rename vault' : 'Create vault'}
        </BusyButton>
      </DialogFooter>
    </form>
  );
};

/** Creates a vault, or renames `vault` when given. */
export const VaultNameDialog = ({
  vault,
  open,
  onOpenChange,
  onSaved,
}: {
  vault?: Vault | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (vault: Vault) => void;
}) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{vault ? 'Rename vault' : 'New vault'}</DialogTitle>
          <DialogDescription>
            The name is encrypted on this device, like everything you put in it.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <VaultNameForm
            vault={vault}
            close={() => onOpenChange(false)}
            {...(onSaved ? { onSaved } : {})}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};

const DeleteVaultForm = ({
  vault,
  itemCount,
  close,
  onDeleted,
}: {
  vault: Vault;
  itemCount: number;
  close: () => void;
  onDeleted: () => void;
}) => {
  const notify = useToast();
  const { deleteVault } = useVaultData();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [error, setError] = React.useState<VaultError>();
  const [busy, setBusy] = React.useState(false);
  useFocusFirstError(formRef, errors);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    // Many items can go at once, so a vault with items asks for its name.
    if (itemCount > 0 && readField(event.currentTarget, 'confirmName').trim() !== vault.name) {
      setErrors({ confirmName: 'Type the vault’s name exactly as it’s shown.' });
      return;
    }

    setErrors({});
    setError(undefined);
    setBusy(true);
    const result = await deleteVault(vault.id);
    setBusy(false);

    // Only report it deleted once the server confirms (PRD §03).
    if (!result.ok) {
      setError(result.error);
      return;
    }
    close();
    notify({ title: `“${vault.name}” deleted`, variant: 'info' });
    onDeleted();
  };

  return (
    <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
      <Alert title="What happens" variant="warning">
        <ul className="list-disc pl-5">
          <li>
            {itemCount === 0
              ? 'The vault is empty, so no items are deleted.'
              : `${itemsLabel(itemCount)} in it ${itemCount === 1 ? 'is' : 'are'} deleted too, on all your devices.`}
          </li>
          {vault.sharedWith > 0 && (
            <li>The {peopleLabel(vault.sharedWith)} it’s shared with lose access too.</li>
          )}
          <li>Encrypted backups are deleted within 30 days.</li>
          <li>You can’t undo this.</li>
        </ul>
      </Alert>
      {error && (
        <Alert title="Not deleted" variant="danger">
          {vaultErrorMessages[error]}
        </Alert>
      )}
      {itemCount > 0 && (
        <Field label={`Type ${vault.name} to confirm`} error={errors['confirmName']}>
          {(control) => (
            <Input name="confirmName" autoComplete="off" spellCheck={false} {...control} />
          )}
        </Field>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel>Keep it</AlertDialogCancel>
        <BusyButton type="submit" variant="destructive" busy={busy} busyLabel="Deleting…">
          Delete vault
        </BusyButton>
      </AlertDialogFooter>
    </form>
  );
};

/** Asks before deleting a vault and everything in it. Your last vault can't be deleted. */
export const DeleteVaultDialog = ({
  vault,
  itemCount,
  isLastVault,
  open,
  onOpenChange,
  onDeleted,
}: {
  vault: Vault;
  itemCount: number;
  isLastVault: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
}) => {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        {isLastVault ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>You can’t delete your only vault</AlertDialogTitle>
              <AlertDialogDescription>
                You always keep at least one vault. Create another one first if you want to delete “
                {vault.name}”.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Close</AlertDialogCancel>
            </AlertDialogFooter>
          </>
        ) : (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete “{vault.name}”?</AlertDialogTitle>
              <AlertDialogDescription>
                The vault and everything in it are deleted.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {open && (
              <DeleteVaultForm
                vault={vault}
                itemCount={itemCount}
                close={() => onOpenChange(false)}
                onDeleted={onDeleted}
              />
            )}
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
};

const MoveItemForm = ({
  item,
  close,
  onMove,
  attachmentCount,
}: {
  item: RecordRef & { name: string };
  close: () => void;
  onMove: (vaultId: string) => Promise<{ ok: boolean }>;
  attachmentCount: number;
}) => {
  const notify = useToast();
  const { vaults = [] } = useVaultData();
  const { data, catalog } = useConnectedRecords();
  const [destinationId, setDestinationId] = React.useState('');
  const [choiceError, setChoiceError] = React.useState<string>();
  const [failed, setFailed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const labelId = React.useId();
  const errorId = React.useId();

  const source = vaults.find((vault) => vault.id === item.vaultId);
  const destinations = vaults.filter((vault) => vault.id !== item.vaultId);
  const destination = destinations.find((vault) => vault.id === destinationId);
  const broken = data.links
    .filter((link) => linkIncludes(link, item))
    .map((link) => catalog.get(recordKey(relatedRef(link, item))))
    .filter((record) => record && record.ref.vaultId !== destinationId);
  const affectedPackets = data.records
    .filter((record) => packetIncludes(record, item))
    .map((record) => catalog.get(recordKey(record)))
    .filter((record) => record !== undefined);

  if (destinations.length === 0) {
    return (
      <>
        <p>You have no other vault to move it to. Create one first.</p>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary">Close</Button>
          </DialogClose>
        </DialogFooter>
      </>
    );
  }

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!destination) {
      setChoiceError('Choose a vault.');
      return;
    }

    setChoiceError(undefined);
    setFailed(false);
    setBusy(true);
    const result = await onMove(destination.id);
    setBusy(false);

    if (!result.ok) {
      setFailed(true);
      return;
    }
    close();
    notify({ title: `“${item.name}” moved to ${destination.name}`, variant: 'success' });
  };

  const losesAccess = item.kind === 'credential' && source && source.sharedWith > 0;
  const gainsAccess = item.kind === 'credential' && destination && destination.sharedWith > 0;

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      {failed && (
        <Alert title="Not moved" variant="danger">
          Nithly can’t be reached right now. Try again in a moment.
        </Alert>
      )}
      <div className="flex flex-col gap-2">
        <Label id={labelId} asChild>
          <span>Move to</span>
        </Label>
        <ToggleGroup
          type="single"
          value={destinationId}
          onValueChange={(value) => {
            if (value) setDestinationId(value);
            setChoiceError(undefined);
          }}
          aria-labelledby={labelId}
          {...(choiceError ? { 'aria-describedby': errorId } : {})}
          className="flex-wrap"
        >
          {destinations.map((vault) => (
            <ToggleGroupItem key={vault.id} value={vault.id}>
              {vault.name}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {choiceError && (
          <p id={errorId} className="text-sm font-medium text-destructive">
            {choiceError}
          </p>
        )}
      </div>

      {destination && broken.length > 0 && (
        <Alert title="Links that will be removed" variant="warning">
          <ul className="list-disc pl-5">
            {broken.map((record) => record && <li key={recordKey(record.ref)}>{record.name}</li>)}
          </ul>
          <p>
            Those records stay in their current vault. Your favourites and reminders move with this
            record.
          </p>
        </Alert>
      )}

      {destination && affectedPackets.length > 0 && (
        <Alert title="Packet entries that will become unavailable" variant="warning">
          <ul className="list-disc pl-5">
            {affectedPackets.map((record) => (
              <li key={recordKey(record.ref)}>{record.name}</li>
            ))}
          </ul>
          <p>You can replace or remove these entries from each packet.</p>
        </Alert>
      )}

      {destination && attachmentCount > 0 && (
        <Alert title="Attachments move with this document" variant="info">
          All {attachmentCount}{' '}
          {attachmentCount === 1 ? 'attachment and its' : 'attachments and their'} retained versions
          will move to {destination.name}.
        </Alert>
      )}

      {destination && (losesAccess || gainsAccess) && (
        <Alert title="Who can see it changes" variant="warning">
          <ul className="list-disc pl-5">
            {gainsAccess && (
              <li>
                The {peopleLabel(destination.sharedWith)} {destination.name} is shared with will be
                able to open it.
              </li>
            )}
            {losesAccess && source && (
              <li>People who can open only {source.name} won’t see it any more.</li>
            )}
          </ul>
        </Alert>
      )}

      <Alert title="Sample vault" variant="info">
        The real move re-encrypts the item with the new vault’s key. Here it’s only moved in memory.
      </Alert>

      <DialogFooter>
        <DialogClose asChild>
          <Button variant="secondary">Cancel</Button>
        </DialogClose>
        <BusyButton type="submit" busy={busy} busyLabel="Moving…">
          Move item
        </BusyButton>
      </DialogFooter>
    </form>
  );
};

/** Moves an item to another of your vaults. */
export const MoveRecordDialog = ({
  item,
  open,
  onOpenChange,
  onMove,
  attachmentCount = 0,
}: {
  item: RecordRef & { name: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onMove: (vaultId: string) => Promise<{ ok: boolean }>;
  attachmentCount?: number;
}) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Move “{item.name}”</DialogTitle>
          <DialogDescription>Choose the vault it goes to.</DialogDescription>
        </DialogHeader>
        {open && (
          <MoveItemForm
            item={item}
            close={() => onOpenChange(false)}
            onMove={onMove}
            attachmentCount={attachmentCount}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};

export const MoveItemDialog = ({
  item,
  open,
  onOpenChange,
  onMoved,
}: {
  item: VaultItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onMoved?: (item: VaultItem) => void;
}) => {
  const { moveItem } = useVaultData();
  return (
    <MoveRecordDialog
      item={{ ...credentialRef(item), name: item.name }}
      open={open}
      onOpenChange={onOpenChange}
      onMove={async (vaultId) => {
        const result = await moveItem(item.id, vaultId);
        if (result.ok) onMoved?.(result.value);
        return result;
      }}
    />
  );
};
