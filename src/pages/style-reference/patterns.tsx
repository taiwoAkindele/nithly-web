import * as React from 'react';
import {
  CopyIcon,
  EllipsisIcon,
  FolderInputIcon,
  KeyRoundIcon,
  PencilIcon,
  PlusIcon,
  ShieldAlertIcon,
  Trash2Icon,
} from 'lucide-react';
import { Alert } from '@/components/ui/alert';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { SecretField } from '@/components/secret-field';
import { Group, Panel, Section } from './section';
import { sampleItems, type SampleItem } from './sample-data';

/** Row actions. Delete asks for confirmation and names the item. */
const ItemMenu = ({ item }: { item: SampleItem }) => {
  const notify = useToast();
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" aria-label={`More actions for ${item.name}`}>
            <EllipsisIcon aria-hidden />
            <span aria-hidden>More</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>{item.name}</DropdownMenuLabel>
          <DropdownMenuItem>
            <PencilIcon aria-hidden />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              void navigator.clipboard?.writeText(item.username).catch(() => undefined);
              notify({ title: 'Username copied', variant: 'success' });
            }}
          >
            <CopyIcon aria-hidden />
            Copy username
          </DropdownMenuItem>
          <DropdownMenuItem>
            <FolderInputIcon aria-hidden />
            Move to another vault
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setConfirmOpen(true)}>
            <Trash2Icon aria-hidden />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DeleteConfirm item={item} open={confirmOpen} onOpenChange={setConfirmOpen} />
    </>
  );
};

const DeleteConfirm = ({
  item,
  open,
  onOpenChange,
}: {
  item: SampleItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const notify = useToast();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{item.name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            It will be removed from your {item.vault} vault on all your devices. You can’t undo
            this.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => notify({ title: `“${item.name}” deleted`, variant: 'info' })}
          >
            Delete item
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

const ItemIcon = ({ name }: { name: string }) => {
  return (
    <span
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground"
      aria-hidden
    >
      {name.charAt(0)}
    </span>
  );
};

export const TableSection = () => {
  return (
    <Section
      id="table"
      title="Item list"
      description="A table on wider screens. On phones each row becomes a card, so nothing needs sideways scrolling."
    >
      {/* Tablet and desktop */}
      <div className="hidden overflow-hidden rounded-md border border-divider bg-surface md:block">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Name</TableHead>
              <TableHead>Username</TableHead>
              <TableHead className="w-76">Password</TableHead>
              <TableHead className="hidden lg:table-cell">Updated</TableHead>
              <TableHead className="w-0">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sampleItems.map((item) => (
              <TableRow key={item.id}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <ItemIcon name={item.name} />
                    <div className="flex flex-col">
                      <span className="font-semibold">{item.name}</span>
                      <span className="text-sm text-muted-foreground">{item.vault}</span>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="max-w-48 truncate">{item.username}</TableCell>
                <TableCell>
                  <SecretField label={`${item.name} password`} value={item.password} compact />
                </TableCell>
                <TableCell className="hidden text-muted-foreground lg:table-cell">
                  {item.updated}
                </TableCell>
                <TableCell>
                  <ItemMenu item={item} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Phones */}
      <ul className="flex flex-col gap-3 md:hidden">
        {sampleItems.map((item) => (
          <li key={item.id} className="rounded-md border border-divider bg-surface p-4">
            <div className="flex items-start gap-3">
              <ItemIcon name={item.name} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold">{item.name}</span>
                <span className="truncate text-sm text-muted-foreground">{item.username}</span>
              </div>
              <ItemMenu item={item} />
            </div>
            <SecretField
              label={`${item.name} password`}
              value={item.password}
              className="mt-3 rounded-md bg-background py-1 pl-3"
            />
          </li>
        ))}
      </ul>
    </Section>
  );
};

export const CardSection = () => {
  return (
    <Section
      id="cards"
      title="Cards"
      description="Cards group related content. Empty states explain what to do first; warnings use plain language."
    >
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRoundIcon className="size-5 text-link" aria-hidden />
              Personal
            </CardTitle>
            <CardDescription>12 items · updated today</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Badge>Logins</Badge>
            <Badge>Wi-Fi</Badge>
            <Badge>Recovery codes</Badge>
          </CardContent>
          <CardFooter>
            <Button variant="secondary" className="w-full">
              Open vault
            </Button>
          </CardFooter>
        </Card>

        <Card className="items-center text-center">
          <CardHeader className="w-full justify-items-center">
            <span className="mb-2 inline-flex size-12 items-center justify-center rounded-md bg-raised">
              <PlusIcon className="size-6 text-link" aria-hidden />
            </span>
            <CardTitle>Your vault is empty</CardTitle>
            <CardDescription>
              Add your first password, like your email or Wi-Fi. Only you can see what you save.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button>
              <PlusIcon aria-hidden />
              Add your first item
            </Button>
          </CardFooter>
        </Card>

        <Card className="border-input">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlertIcon className="size-5 text-destructive" aria-hidden />
              Keep your recovery kit safe
            </CardTitle>
            <CardDescription>
              If you forget your master password and lose your recovery kit, nobody can open your
              vault, not even Nithly. Print it or store it somewhere safe offline.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button variant="secondary">I’ve stored it safely</Button>
          </CardFooter>
        </Card>
      </div>
    </Section>
  );
};

export const MenuDialogSection = () => {
  const notify = useToast();
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const example = sampleItems[2];
  return (
    <Section
      id="overlays"
      title="Menus & dialogs"
      description="Menus hold secondary actions. Dialogs keep focus inside until closed and close with Escape. On phones they rise from the bottom of the screen."
    >
      <Panel className="flex flex-wrap gap-3">
        <ItemMenu item={sampleItems[0]} />

        <Dialog>
          <DialogTrigger asChild>
            <Button>
              <PlusIcon aria-hidden />
              Add item
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add item</DialogTitle>
              <DialogDescription>
                Saved to your Personal vault and encrypted first.
              </DialogDescription>
            </DialogHeader>
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                notify({
                  title: 'Item saved',
                  description: 'Sample only. Nothing was stored.',
                  variant: 'success',
                });
              }}
            >
              <Field label="Name">
                {(controlProps) => <Input placeholder="e.g. Email" {...controlProps} />}
              </Field>
              <Field label="Username or email">
                {(controlProps) => <Input {...controlProps} />}
              </Field>
              <Field label="Password">
                {(controlProps) => <PasswordInput {...controlProps} />}
              </Field>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="secondary">Cancel</Button>
                </DialogClose>
                <Button type="submit">Save item</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
          <Trash2Icon aria-hidden />
          Delete “{example.name}”
        </Button>
        <DeleteConfirm item={example} open={deleteOpen} onOpenChange={setDeleteOpen} />
      </Panel>
    </Section>
  );
};

export const NotificationSection = () => {
  const notify = useToast();
  return (
    <Section
      id="notifications"
      title="Notifications"
      description="Brief notifications confirm an action and disappear on their own (they pause while hovered or focused). Messages that need attention stay on the page."
    >
      <div className="flex flex-col gap-6">
        <Panel>
          <Group title="Brief notifications">
            <div className="flex flex-wrap gap-3">
              <Button
                variant="secondary"
                onClick={() => notify({ title: 'Item saved', variant: 'success' })}
              >
                Show success
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  notify({
                    title: 'Vault locked',
                    description: 'Locked after 5 minutes without activity.',
                    variant: 'info',
                  })
                }
              >
                Show information
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  notify({
                    title: 'Couldn’t save',
                    description:
                      'Check your connection and try again. Your changes are still here.',
                    variant: 'danger',
                  })
                }
              >
                Show error
              </Button>
            </div>
          </Group>
        </Panel>
        <div className="grid gap-3 md:grid-cols-2">
          <Alert variant="info" title="Your vault locks automatically">
            After 5 minutes without activity. Unlock it with your master password.
          </Alert>
          <Alert variant="success" title="Recovery kit saved">
            You can create a new one any time in Security settings.
          </Alert>
          <Alert variant="warning" title="This item was changed on another device">
            Reload to see the latest version before you edit it.
          </Alert>
          <Alert variant="danger" title="Wrong master password">
            Check that Caps Lock is off and try again.
          </Alert>
        </div>
      </div>
    </Section>
  );
};
