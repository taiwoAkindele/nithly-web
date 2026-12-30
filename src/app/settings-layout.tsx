import type { ReactNode } from 'react';
import { NavLink, Outlet, useOutletContext } from 'react-router';
import { cn } from '@/lib/utils';

/** What the application shell hands its pages: the workspace it is showing, if any. */
export type ShellContext = { workspaceId: string | undefined };
const useSettingsContext = () =>
  useOutletContext<ShellContext | undefined>() ?? { workspaceId: undefined };

/** Shared by both levels of settings tabs: the same underline tabs as Team and Websites. */
const tabClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'relative -mb-px shrink-0 border-b-2 border-transparent px-1 py-2.5 text-sm font-medium whitespace-nowrap text-muted-foreground hover:text-foreground',
    isActive && 'border-link text-foreground',
  );

/** The second level: the pages inside the chosen tab, as compact pills. */
const pageClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex min-h-10 shrink-0 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground hover:bg-hover hover:text-foreground',
    isActive && 'bg-primary/12 font-semibold text-foreground',
  );

/**
 * One Settings area. Workspace settings belong to a workspace and account settings to
 * the person, so each keeps its own address; the tabs join them. The Workspace tab
 * follows the workspace the shell shows. With no workspace there is only Account, so the
 * tab row is left out rather than showing a single tab.
 */
const SettingsLayout = ({
  label,
  links,
}: {
  label: string;
  links: readonly { to: string; label: string }[];
}) => {
  const { workspaceId } = useSettingsContext();
  return (
    <div className="min-w-0">
      {workspaceId && (
        <nav
          aria-label="Settings"
          className="mb-4 flex gap-5 overflow-x-auto border-b border-divider"
        >
          <NavLink to={`/organizations/${workspaceId}/settings`} className={tabClass}>
            Workspace
          </NavLink>
          <NavLink to="/account/settings" className={tabClass}>
            Account
          </NavLink>
        </nav>
      )}
      <nav aria-label={label} className="mb-8 flex gap-1 overflow-x-auto">
        {links.map(({ to, label: text }) => (
          <NavLink key={to} to={to} end className={pageClass}>
            {text}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
};

export const AccountSettingsLayout = () => (
  <SettingsLayout
    label="Account settings"
    links={[
      { to: '/account/settings/security', label: 'Security' },
      { to: '/account/settings/preferences', label: 'Preferences' },
    ]}
  />
);

export const WorkspaceSettingsLayout = () => (
  <SettingsLayout
    label="Workspace settings"
    links={[
      { to: 'general', label: 'General' },
      { to: 'roles', label: 'Roles and permissions' },
      { to: 'email', label: 'Email' },
      { to: 'privacy', label: 'Privacy' },
      { to: 'personal-data', label: 'Personal data' },
    ]}
  />
);

/** A titled group of read-first settings rows. */
export const SettingsSection = ({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) => (
  <section aria-labelledby={id}>
    <h2 id={id} className="text-lg font-semibold">
      {title}
    </h2>
    {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
    <dl className="mt-3 divide-y divide-divider border-y border-divider">{children}</dl>
  </section>
);

/** One setting: its name, its current value, and the action that changes it. */
export const SettingsRow = ({
  label,
  children,
  action,
}: {
  label: string;
  children: ReactNode;
  action?: ReactNode;
}) => (
  <div className="grid gap-1.5 py-4 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-6">
    <dt className="text-sm font-medium sm:pt-0.5">{label}</dt>
    <dd className="flex min-w-0 flex-wrap items-start justify-between gap-3 text-sm">
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </dd>
  </div>
);
