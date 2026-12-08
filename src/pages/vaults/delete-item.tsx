import * as React from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/components/ui/toast';
import type { VaultItem } from '@/vault/item-service';
import { useVaultData } from '@/vault/vault-data';

/** Asks before deleting, and names the item and its vault (PRD §03). */
export const DeleteItemDialog = ({
  item,
  vaultName,
  open,
  onOpenChange,
  onDeleted,
}: {
  item: VaultItem;
  vaultName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
}) => {
  const notify = useToast();
  const { deleteItem: remove } = useVaultData();
  const [busy, setBusy] = React.useState(false);

  const confirm = async (event: React.MouseEvent) => {
    // Stay open until the deletion is confirmed; never claim it early (PRD §03).
    event.preventDefault();
    setBusy(true);
    const result = await remove(item.id);
    setBusy(false);

    if (!result.ok) {
      notify({
        title: 'Not deleted',
        description:
          result.error === 'not_found'
            ? 'This item no longer exists.'
            : 'Nithly can’t be reached right now. Try again in a moment.',
        variant: 'danger',
      });
      onOpenChange(false);
      return;
    }
    onOpenChange(false);
    notify({ title: `“${item.name}” deleted`, variant: 'info' });
    onDeleted?.();
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{item.name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            It will be removed from your {vaultName} vault on all your devices. You can’t undo this.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction onClick={confirm} disabled={busy}>
            {busy ? 'Deleting…' : 'Delete item'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
