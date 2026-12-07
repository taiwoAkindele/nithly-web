import { LoaderCircleIcon, PlusIcon, SearchIcon, Trash2Icon, UploadIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { SecretField } from '@/components/secret-field';
import { Alert } from '@/components/ui/alert';
import { Group, Panel, Section } from './section';
import { sampleItems } from './sample-data';

export const ButtonSection = () => {
  return (
    <Section
      id="buttons"
      title="Buttons"
      description="One primary button per screen for the main action. Every button has a text label; icons only support it."
    >
      <Panel className="flex flex-col gap-6">
        <Group title="Variants">
          <div className="flex flex-wrap gap-3">
            <Button>
              <PlusIcon aria-hidden />
              Add item
            </Button>
            <Button variant="secondary">
              <UploadIcon aria-hidden />
              Import
            </Button>
            <Button variant="ghost">Cancel</Button>
            <Button variant="destructive">
              <Trash2Icon aria-hidden />
              Delete item
            </Button>
            <Button variant="link">Learn more</Button>
          </div>
        </Group>
        <Group title="Sizes">
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm">Small</Button>
            <Button>Default (44px)</Button>
            <Button size="lg">Large</Button>
          </div>
        </Group>
        <Group title="States">
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled>Disabled</Button>
            <Button disabled aria-live="polite">
              <LoaderCircleIcon className="animate-spin" aria-hidden />
              Saving…
            </Button>
            <Button variant="secondary" disabled>
              Disabled
            </Button>
          </div>
        </Group>
      </Panel>
    </Section>
  );
};

export const InputSection = () => {
  return (
    <Section
      id="inputs"
      title="Inputs & focus"
      description="Every field has a visible label. Hints sit below the field; errors say what went wrong and how to fix it. Press Tab to move through the page: every control shows the same focus ring."
    >
      <Panel className="grid gap-6 md:grid-cols-2">
        <Field label="Name" hint="What you will search for, like “Home Wi-Fi”.">
          {(controlProps) => <Input placeholder="e.g. Email" {...controlProps} />}
        </Field>
        <Field label="Email address" error="Enter an email address, like name@example.com.">
          {(controlProps) => <Input type="email" defaultValue="alex@" {...controlProps} />}
        </Field>
        <Field
          label="Master password"
          hint="Use at least 12 characters. A short sentence is easy to remember."
        >
          {(controlProps) => <PasswordInput defaultValue="sample-long-phrase" {...controlProps} />}
        </Field>
        <Field label="Search your vault">
          {(controlProps) => (
            <div className="relative">
              <SearchIcon
                className="pointer-events-none absolute top-1/2 left-3 size-[1.125rem] -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                placeholder="Search by name or username"
                className="pl-10"
                {...controlProps}
              />
            </div>
          )}
        </Field>
        <Field label="Notes" hint="Optional. Notes are encrypted too.">
          {(controlProps) => (
            <textarea
              rows={3}
              className="min-h-24 w-full rounded-md border border-input bg-surface px-3 py-2.5 text-base text-foreground placeholder:text-muted-foreground"
              placeholder="Anything you want to remember"
              {...controlProps}
            />
          )}
        </Field>
        <Field label="Vault" hint="Disabled fields are dimmed and skipped by Tab.">
          {(controlProps) => <Input disabled defaultValue="Personal" {...controlProps} />}
        </Field>
      </Panel>
    </Section>
  );
};

export const SecretSection = () => {
  const wifi = sampleItems[1];
  return (
    <Section
      id="secrets"
      title="Masked passwords"
      description="Values stay hidden until you choose Show, and only that one value appears. They hide again when you switch tabs. Copy confirms with “Copied”, which screen readers also announce."
    >
      <Panel className="flex max-w-xl flex-col divide-y divide-divider p-0 sm:p-0">
        <div className="flex flex-col gap-1 p-4">
          <p className="text-sm font-semibold text-muted-foreground">Network name</p>
          <p className="font-mono text-[0.9375rem]">{wifi.username}</p>
        </div>
        <div className="flex flex-col gap-1 p-4">
          <p className="text-sm font-semibold text-muted-foreground">Password</p>
          <SecretField label="Wi-Fi password" value={wifi.password} />
        </div>
      </Panel>
      <Alert variant="info" title="Sample data" className="mt-4 max-w-xl">
        Every value on this page is made up. Real passwords never appear in the design system.
      </Alert>
    </Section>
  );
};

export const BadgeSection = () => {
  return (
    <Section id="badges" title="Badges" description="Short labels for status or category.">
      <Panel className="flex flex-wrap gap-2">
        <Badge>Personal</Badge>
        <Badge variant="outline">Work</Badge>
        <Badge variant="brand">New</Badge>
        <Badge variant="success">Saved</Badge>
        <Badge variant="danger">Weak password</Badge>
      </Panel>
    </Section>
  );
};
