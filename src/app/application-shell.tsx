import { useEffect, useState } from 'react';
import {
  ChartColumn,
  Check,
  ChevronsUpDown,
  ClipboardList,
  ContactRound,
  Globe,
  House,
  LayoutGrid,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings2,
  Sun,
  UserRound,
  Users,
  Workflow,
} from 'lucide-react';
import {
  Link,
  NavLink,
  Outlet,
  matchPath,
  useFetcher,
  useLoaderData,
  useLocation,
  useNavigation,
  useRouteLoaderData,
  type LoaderFunctionArgs,
} from 'react-router';
import brandMark from '@/assets/brand/nithly-mark.svg';
import { Logo } from '@/components/logo';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { ToastProvider } from '@/components/ui/toast';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useTheme } from '@/hooks/use-theme';
import type { Theme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { requireAuthentication } from '@/api/transport';
import { accountApi } from '@/features/account/api';
import { workspacesApi } from '@/features/workspaces/api';
import { AuthErrorToast } from '@/features/identity/auth-error-toast';
import type { signOut } from '@/features/identity/identity';
import { displayName, Initials, initialsOf } from '@/components/initials';
import { NewWorkspaceDialog } from '@/features/workspaces/new-workspace-dialog';
import { can, roleLabels } from '@/lib/permissions';
import type { ShellContext } from './settings-layout';

const workspaceAt = (pathname: string) =>
  matchPath('/organizations/:orgId/*', pathname)?.params.orgId;

export const loadApplication = async ({ request }: LoaderFunctionArgs) => {
  const { signal } = request;
  const [profile, organizations, preference] = await requireAuthentication(
    Promise.all([
      accountApi.accountProfile(signal),
      workspacesApi.listOrganizations(signal),
      workspacesApi.workspacePreference(signal),
    ]),
  );
  return { profile, organizations, preference };
};

export const useApplicationData = () => {
  const data = useRouteLoaderData<typeof loadApplication>('authenticated');
  if (!data) throw new Error('The signed-in application is unavailable.');
  return data;
};

type Workspace = Awaited<ReturnType<typeof loadApplication>>['organizations'][number];

const navigationClass = (isActive: boolean, compact: boolean) =>
  cn(
    'flex min-h-10 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium text-muted-foreground hover:bg-hover hover:text-foreground',
    isActive && 'bg-primary/12 font-semibold text-foreground [&_svg]:text-link',
    compact && 'justify-center px-0',
  );

/** Selecting, creating and finding workspaces happens here and nowhere else in the shell. */
const WorkspaceSwitcher = ({
  organizations,
  active,
  compact,
  close,
  onNewWorkspace,
  className,
}: {
  organizations: Workspace[];
  active: Workspace | undefined;
  compact: boolean;
  close?: (() => void) | undefined;
  onNewWorkspace: () => void;
  className?: string;
}) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button
        variant="ghost"
        // Named by its own text, the workspace's name first (WCAG 2.5.3); the initials are hidden.
        title={active?.name ?? 'Choose a workspace'}
        className={cn(
          'w-full justify-start gap-2 rounded-md border border-divider bg-surface p-1.5 text-sm',
          compact && 'justify-center',
          className,
        )}
      >
        {active ? (
          <Initials kind="workspace" size="sm" text={initialsOf(active.name)} />
        ) : (
          <span className="flex size-7 shrink-0 items-center justify-center" aria-hidden>
            <LayoutGrid className="size-4 text-muted-foreground" />
          </span>
        )}
        <span className={compact ? 'sr-only' : 'min-w-0 flex-1 truncate text-left'}>
          {active?.name ?? 'Choose a workspace'}
        </span>
        {active && <span className="sr-only">. Switch workspace</span>}
        {!compact && <ChevronsUpDown className="size-4 text-muted-foreground" aria-hidden />}
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="max-h-[min(24rem,60dvh)] w-64 overflow-y-auto">
      <DropdownMenuLabel>Your workspaces</DropdownMenuLabel>
      {organizations.map(({ id, name, role }) => (
        <DropdownMenuItem key={id} asChild onSelect={close}>
          <Link to={`/organizations/${id}`} aria-current={id === active?.id ? 'true' : undefined}>
            <Initials kind="workspace" size="sm" text={initialsOf(name)} />
            <span className="min-w-0 flex-1 truncate">{name}</span>
            {id === active?.id ? (
              <Check aria-label="Current workspace" className="text-link" />
            ) : (
              <span className="text-xs text-muted-foreground">{roleLabels[role]}</span>
            )}
          </Link>
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        onSelect={() => {
          close?.();
          onNewWorkspace();
        }}
      >
        <Plus aria-hidden /> New workspace
      </DropdownMenuItem>
      <DropdownMenuItem asChild onSelect={close}>
        <Link to="/organizations">
          <LayoutGrid aria-hidden /> All workspaces
        </Link>
      </DropdownMenuItem>
      {active && can(active, 'workspace.update') && (
        <DropdownMenuItem asChild onSelect={close}>
          <Link to={`/organizations/${active.id}/settings/general`}>
            <Settings2 aria-hidden /> Manage {active.name}
          </Link>
        </DropdownMenuItem>
      )}
    </DropdownMenuContent>
  </DropdownMenu>
);

const Sidebar = ({
  organizations,
  active,
  person,
  compact,
  close,
  onNewWorkspace,
  signOut,
  signingOut,
  theme,
  setTheme,
  hideSwitcher = false,
}: {
  organizations: Workspace[];
  active: Workspace | undefined;
  person: { name: string; email: string; initials: string };
  compact: boolean;
  /** The phone drawer leaves the switcher in the top bar. */
  hideSwitcher?: boolean;
  close?: () => void;
  onNewWorkspace: () => void;
  signOut: () => void;
  signingOut: boolean;
  theme: Theme;
  setTheme: (theme: Theme) => void;
}) => {
  const workspacePath = active && `/organizations/${active.id}`;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-1.5">
        {!hideSwitcher && (
          <WorkspaceSwitcher
            organizations={organizations}
            active={active}
            compact={compact}
            close={close}
            onNewWorkspace={onNewWorkspace}
          />
        )}
        {workspacePath && (
          <nav aria-label={`${active.name} navigation`} className="flex flex-col gap-1 py-2">
            {[
              { path: workspacePath, text: 'Home', icon: House, end: true },
              ...(can(active, 'websites.read')
                ? [{ path: `${workspacePath}/websites`, text: 'Websites', icon: Globe, end: false }]
                : []),
              ...(can(active, 'forms.read')
                ? [
                    {
                      path: `${workspacePath}/forms`,
                      text: 'Forms',
                      icon: ClipboardList,
                      end: false,
                    },
                  ]
                : []),
              ...(can(active, 'contacts.read')
                ? [
                    {
                      path: `${workspacePath}/contacts`,
                      text: 'Contacts',
                      icon: ContactRound,
                      end: false,
                    },
                  ]
                : []),
              ...(can(active, 'campaigns.read')
                ? [
                    {
                      path: `${workspacePath}/campaigns`,
                      text: 'Campaigns',
                      icon: Megaphone,
                      end: false,
                    },
                  ]
                : []),
              ...(can(active, 'automation.read')
                ? [
                    {
                      path: `${workspacePath}/automation`,
                      text: 'Automation',
                      icon: Workflow,
                      end: false,
                    },
                  ]
                : []),
              ...(can(active, 'reports.read')
                ? [
                    {
                      path: `${workspacePath}/reports`,
                      text: 'Reports',
                      icon: ChartColumn,
                      end: false,
                    },
                  ]
                : []),
              ...(can(active, 'members.read')
                ? [{ path: `${workspacePath}/team`, text: 'Team', icon: Users, end: false }]
                : []),
            ].map(({ path, text, icon: Icon, end }) => (
              <NavLink
                key={path}
                to={path}
                end={end}
                title={compact ? text : undefined}
                aria-label={compact ? text : undefined}
                onClick={close}
                className={({ isActive }) => navigationClass(isActive, compact)}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                {!compact && text}
              </NavLink>
            ))}
          </nav>
        )}
      </div>
      <div className="mt-auto border-t border-divider pt-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              // Named by its own text, the person's name first (WCAG 2.5.3).
              title={person.name}
              className={cn(
                'w-full justify-start gap-2 px-1.5 text-left',
                compact && 'justify-center',
              )}
            >
              <Initials kind="person" size="sm" text={person.initials} />
              <span className={compact ? 'sr-only' : 'min-w-0 flex-1 truncate'}>{person.name}</span>
              <span className="sr-only">. Account menu</span>
              {!compact && <ChevronsUpDown className="size-4 text-muted-foreground" aria-hidden />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top" className="w-64">
            <DropdownMenuLabel className="font-normal">
              <span className="block truncate font-semibold text-foreground">{person.name}</span>
              {person.name !== person.email && (
                <span className="block break-all">{person.email}</span>
              )}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild onSelect={close}>
              <Link to="/account/profile">
                <UserRound aria-hidden /> Profile
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild onSelect={close}>
              <Link
                to={
                  active
                    ? `/organizations/${active.id}/settings/general`
                    : '/account/settings/security'
                }
              >
                <Settings2 aria-hidden /> Settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
              {theme === 'dark' ? <Sun aria-hidden /> : <Moon aria-hidden />}
              {theme === 'dark' ? 'Use light theme' : 'Use dark theme'}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={signingOut} onSelect={signOut}>
              <LogOut aria-hidden />
              {signingOut ? 'Signing out…' : 'Sign out'}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
};

export const ApplicationShell = () => {
  const { profile, organizations, preference } = useLoaderData<typeof loadApplication>();
  const { pathname } = useLocation();
  const navigation = useNavigation();
  const logout = useFetcher<typeof signOut>();
  const [theme, setTheme] = useTheme();
  // Phones get a drawer, tablets a compact rail, and desktops a full sidebar that can collapse.
  const tablet = useMediaQuery('(min-width: 48rem)', true);
  const desktop = useMediaQuery('(min-width: 64rem)', true);
  const [collapsed, setCollapsed] = useState(false);
  const compact = collapsed || !desktop;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const routeWorkspaceId = workspaceAt(pathname);
  const routeWorkspace = organizations.find(({ id }) => id === routeWorkspaceId);

  // Pages outside a workspace (account settings, the workspace list) keep the last one
  // opened in this visit, or the stored preference, so the way back is always visible.
  const [recentId, setRecentId] = useState(preference.organizationId);
  if (routeWorkspace && routeWorkspace.id !== recentId) {
    setRecentId(routeWorkspace.id);
  }
  const active = routeWorkspaceId
    ? routeWorkspace
    : organizations.find(({ id }) => id === recentId);

  const openedWorkspaceId = routeWorkspace?.id;
  useEffect(() => {
    if (!openedWorkspaceId) return;
    const controller = new AbortController();
    // Best effort: a failure only means the next visit opens the workspace list.
    workspacesApi.setWorkspacePreference(openedWorkspaceId, controller.signal).catch(() => {});
    return () => controller.abort();
  }, [openedWorkspaceId]);

  const switchingWorkspace =
    navigation.location && workspaceAt(navigation.location.pathname) !== routeWorkspaceId;
  const workspaceSection = () => {
    if (matchPath('/organizations/:orgId/settings/*', pathname)) return 'Settings';
    if (matchPath('/organizations/:orgId/websites/*', pathname)) return 'Websites';
    if (matchPath('/organizations/:orgId/forms/*', pathname)) return 'Forms';
    if (matchPath('/organizations/:orgId/contacts/*', pathname)) return 'Contacts';
    if (matchPath('/organizations/:orgId/campaigns/*', pathname)) return 'Campaigns';
    if (matchPath('/organizations/:orgId/automation/*', pathname)) return 'Automation';
    if (matchPath('/organizations/:orgId/reports', pathname)) return 'Reports';
    if (matchPath('/organizations/:orgId/team', pathname)) return 'Team';
    return 'Home';
  };
  const currentSection = () => {
    if (pathname.startsWith('/account/profile')) return 'Profile';
    if (pathname.startsWith('/account/')) return 'Settings';
    return routeWorkspace ? workspaceSection() : 'All workspaces';
  };
  const section = currentSection();
  const name = displayName(profile);

  const sidebarProps = {
    organizations,
    active,
    person: {
      name,
      email: profile.email,
      initials: initialsOf([profile.firstName, profile.lastName].join(' '), profile.email),
    },
    onNewWorkspace: () => setCreatingWorkspace(true),
    theme,
    setTheme,
    signingOut: logout.state !== 'idle',
    signOut: () => void logout.submit(null, { method: 'post', action: '/sign-out' }),
  };

  return (
    <ToastProvider key={profile.id}>
      <AuthErrorToast error={logout.data} />
      <NewWorkspaceDialog open={creatingWorkspace} onOpenChange={setCreatingWorkspace} />
      <div
        className={cn(
          'min-h-dvh',
          tablet && 'grid',
          tablet &&
            (compact
              ? 'grid-cols-[3.5rem_minmax(0,1fr)]'
              : 'grid-cols-[14.5rem_minmax(0,1fr)] xl:grid-cols-[15.5rem_minmax(0,1fr)]'),
        )}
      >
        {tablet && (
          <aside
            id="application-sidebar"
            className="sticky top-0 flex h-dvh min-w-0 flex-col border-r border-divider bg-surface bg-linear-to-b from-primary/6 to-transparent"
          >
            <Link
              to="/"
              aria-label="Nithly home"
              className={cn(
                'flex h-14 shrink-0 items-center rounded-sm px-4',
                compact && 'justify-center px-0',
              )}
            >
              {compact ? (
                <img src={brandMark} alt="" className="size-7" />
              ) : (
                <Logo className="h-7" />
              )}
            </Link>
            <div className={cn('flex min-h-0 flex-1 flex-col px-3 pb-3', compact && 'px-1.5')}>
              <Sidebar {...sidebarProps} compact={compact} />
            </div>
          </aside>
        )}
        <div className="min-w-0">
          <header className="sticky top-0 z-20 flex h-14 min-w-0 items-center gap-2 border-b border-divider bg-background px-2 sm:px-4">
            {desktop && (
              <Button
                variant="ghost"
                size="sm"
                className="size-9 px-0"
                aria-label={compact ? 'Expand navigation' : 'Collapse navigation'}
                aria-controls="application-sidebar"
                aria-expanded={!compact}
                onClick={() => setCollapsed((current) => !current)}
              >
                {compact ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
              </Button>
            )}
            {!tablet && (
              <>
                <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                  <SheetTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="size-9 px-0"
                      aria-label="Open navigation"
                    >
                      <Menu aria-hidden />
                    </Button>
                  </SheetTrigger>
                  <SheetContent>
                    <SheetTitle className="sr-only">Application navigation</SheetTitle>
                    <Link
                      to="/"
                      aria-label="Nithly home"
                      onClick={() => setMobileOpen(false)}
                      className="w-fit"
                    >
                      <Logo className="h-7" />
                    </Link>
                    <Sidebar
                      {...sidebarProps}
                      compact={false}
                      hideSwitcher
                      close={() => setMobileOpen(false)}
                    />
                  </SheetContent>
                </Sheet>
                {/* On phones the workspace stays one tap away, outside the drawer. */}
                <div className="min-w-0 flex-1">
                  <WorkspaceSwitcher
                    organizations={organizations}
                    active={active}
                    compact={false}
                    onNewWorkspace={sidebarProps.onNewWorkspace}
                    className="max-w-64 border-transparent bg-transparent"
                  />
                </div>
              </>
            )}
            {tablet && (
              <nav
                aria-label="Breadcrumb"
                className="flex min-w-0 flex-1 items-center gap-2 truncate text-sm font-medium"
              >
                {routeWorkspace && (
                  <>
                    <Link
                      to={`/organizations/${routeWorkspace.id}`}
                      className="min-w-0 truncate text-muted-foreground no-underline hover:text-foreground"
                    >
                      {routeWorkspace.name}
                    </Link>
                    <span aria-hidden className="text-muted-foreground">
                      /
                    </span>
                  </>
                )}
                <span aria-current="page" className="shrink-0">
                  {section}
                </span>
              </nav>
            )}
          </header>
          <main
            id="main"
            tabIndex={-1}
            data-slot="main"
            className="mx-auto min-w-0 max-w-[96rem] px-4 py-6 sm:px-7 sm:py-8 lg:px-9"
            aria-busy={Boolean(switchingWorkspace)}
          >
            {switchingWorkspace ? (
              <p role="status" className="text-sm text-muted-foreground">
                Loading workspace…
              </p>
            ) : (
              <Outlet
                key={`${profile.id}:${routeWorkspaceId ?? ''}`}
                context={{ workspaceId: active?.id } satisfies ShellContext}
              />
            )}
          </main>
        </div>
      </div>
    </ToastProvider>
  );
};
