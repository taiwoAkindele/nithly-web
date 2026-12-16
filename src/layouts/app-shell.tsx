import * as React from 'react';
import {
  BellIcon,
  FileTextIcon,
  FolderHeartIcon,
  HomeIcon,
  KeyRoundIcon,
  LockIcon,
  LogOutIcon,
  MenuIcon,
  PackageIcon,
  UserIcon,
  UsersIcon,
  VaultIcon,
} from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { WorkspaceProvider } from '@/accounts/workspace-provider';
import { useSignOut } from '@/auth/use-sign-out';
import { AutoLockProvider } from '@/account/auto-lock';
import { VaultDataProvider } from '@/vault/vault-data';
import { ConnectedRecordsProvider } from '@/records/connected-records';
import { useProfile, useSession } from '@/auth/session';
import { Logo } from '@/components/logo';
import { SkipLink } from '@/components/skip-link';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { initialsOf } from '@/sample/workspace';
import { GlobalSearch, GlobalSearchProvider } from './global-search';
import { Avatar } from './page-header';

/** Account is not here: it opens from the account menu in the header. */
const areas = [
  { to: '/overview', label: 'Home', icon: HomeIcon },
  { to: '/passwords', label: 'Passwords', icon: KeyRoundIcon },
  { to: '/vaults', label: 'Vaults', icon: VaultIcon },
  { to: '/documents', label: 'Documents', icon: FileTextIcon },
  { to: '/assets', label: 'Assets', icon: PackageIcon },
  { to: '/reminders', label: 'Reminders', icon: BellIcon },
  { to: '/preparation', label: 'Preparation', icon: FolderHeartIcon },
  { to: '/people', label: 'People', icon: UsersIcon },
] as const;

const MainNav = ({ onNavigate }: { onNavigate?: () => void }) => {
  return (
    <ul className="flex flex-col gap-0.5">
      {areas.map(({ to, label, icon: Icon }) => (
        <li key={to}>
          {/* NavLink sets aria-current="page", also on pages under it (a vault under Vaults). */}
          <NavLink
            to={to}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex min-h-11 items-center gap-3 rounded-md px-3 text-[0.9375rem] no-underline transition-colors hover:bg-hover hover:text-foreground [&_svg]:size-[1.125rem]',
                isActive ? 'bg-hover font-semibold text-foreground' : 'text-muted-foreground',
              )
            }
          >
            <Icon aria-hidden />
            {label}
          </NavLink>
        </li>
      ))}
    </ul>
  );
};

const AccountMenu = () => {
  const { lock } = useSession();
  const leave = useSignOut();
  const { name, email } = useProfile();
  const navigate = useNavigate();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="ml-auto gap-2 rounded-full pr-3 pl-1">
          <Avatar initials={initialsOf(name)} />
          <span className="sr-only sm:not-sr-only">{name}</span>
          <span className="sr-only">, account menu</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex flex-col gap-0.5 text-sm">
          <span className="text-foreground">{name}</span>
          <span className="font-normal">{email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/account')}>
          <UserIcon aria-hidden />
          Account
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={lock}>
          <LockIcon aria-hidden />
          Lock
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={leave}>
          <LogOutIcon aria-hidden />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

/**
 * The frame around every unlocked page: the sidebar from 1024px, a Menu button
 * below that, search and the account menu in the header. Lock and Sign out
 * change the session; the route guard then leaves the app.
 *
 * The unlocked vaults and items are held around the whole shell, so the header
 * can search them. Locking unmounts the shell, and with it everything decrypted.
 * Everything inside belongs to the signed-in account's own workspace.
 */
const UnlockedFrame = () => {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const { pathname } = useLocation();

  return (
    <>
      <SkipLink />
      <div className="flex min-h-dvh">
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 border-r border-divider bg-surface p-3 lg:flex">
          <div className="px-3 pt-2">
            <Logo className="h-7" />
          </div>
          <nav aria-label="Main">
            <MainNav />
          </nav>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-40 border-b border-divider bg-background/90 backdrop-blur">
            <div className="flex items-center gap-2 px-4 py-3 sm:gap-3 sm:px-6">
              <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
                <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
                  <SheetTrigger asChild>
                    <Button variant="ghost" className="px-3 lg:hidden">
                      <MenuIcon aria-hidden />
                      Menu
                    </Button>
                  </SheetTrigger>
                  <SheetContent>
                    <SheetTitle className="pt-2.5 pl-3">Menu</SheetTitle>
                    <SheetDescription className="sr-only">
                      Go to another part of Nithly
                    </SheetDescription>
                    <nav aria-label="Main">
                      <MainNav onNavigate={() => setMenuOpen(false)} />
                    </nav>
                  </SheetContent>
                </Sheet>
                <div className="shrink-0 lg:hidden">
                  <Logo className="h-6 sm:h-7" />
                </div>
              </div>
              {/* Home has its own prominent search field, so the header keeps to the icon there. */}
              <GlobalSearch compact={pathname === '/overview'} />
              <div className="flex shrink-0 justify-end lg:min-w-0 lg:flex-1">
                <AccountMenu />
              </div>
            </div>
          </header>

          <main
            id="main"
            tabIndex={-1}
            className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 outline-none sm:px-6 sm:py-10"
          >
            <Outlet />
          </main>
        </div>
      </div>
    </>
  );
};

export const AppShell = () => (
  <WorkspaceProvider>
    <AutoLockProvider>
      <VaultDataProvider>
        <ConnectedRecordsProvider>
          <GlobalSearchProvider>
            <UnlockedFrame />
          </GlobalSearchProvider>
        </ConnectedRecordsProvider>
      </VaultDataProvider>
    </AutoLockProvider>
  </WorkspaceProvider>
);
