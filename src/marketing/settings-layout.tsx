import type { ReactNode } from 'react';
import { NavLink, Outlet } from 'react-router';
import { cn } from '@/lib/utils';

const SettingsLayout = ({
  label,
  links,
}: {
  label: string;
  links: readonly { to: string; label: string }[];
}) => (
  <div className="grid min-w-0 gap-6 lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-10">
    <nav
      aria-label={label}
      className="flex flex-wrap gap-1 border-b border-divider pb-2 lg:flex-col lg:self-start lg:border-r lg:border-b-0 lg:pr-4 lg:pb-0"
    >
      <p className="hidden px-3 pb-1 text-xs font-semibold text-muted-foreground lg:block">
        {label}
      </p>
      {links.map(({ to, label: text }) => (
        <NavLink
          key={to}
          to={to}
          end
          className={({ isActive }) =>
            cn(
              'flex min-h-10 items-center rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-hover hover:text-foreground',
              isActive && 'bg-primary/12 font-semibold text-foreground',
            )
          }
        >
          {text}
        </NavLink>
      ))}
    </nav>
    <div className="min-w-0">
      <Outlet />
    </div>
  </div>
);

export const AccountSettingsLayout = () => (
  <SettingsLayout
    label="Account settings"
    links={[
      { to: 'profile', label: 'Profile' },
      { to: 'security', label: 'Security' },
      { to: 'preferences', label: 'Preferences' },
    ]}
  />
);

export const WorkspaceSettingsLayout = () => (
  <SettingsLayout
    label="Workspace settings"
    links={[
      { to: 'general', label: 'General' },
      { to: 'team', label: 'Team' },
      { to: 'roles', label: 'Roles and permissions' },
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
  <section aria-labelledby={id} className="max-w-3xl">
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
