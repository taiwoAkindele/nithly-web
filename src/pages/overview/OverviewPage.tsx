import { FileKeyIcon, PlusIcon, UserPlusIcon, UsersIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/layouts/page-header';
import { cn } from '@/lib/utils';
import { useProfile } from '@/auth/session';
import { sampleMembers, sampleStats } from '@/sample/workspace';
import { useVaultData } from '@/vault/vault-data';
import { useSecuritySummary } from '../account/AccountPage';

const Stat = ({ value, label, warn = false }: { value: number; label: string; warn?: boolean }) => {
  return (
    <div className="flex flex-col gap-1 rounded-md border border-divider bg-surface p-4">
      <span
        className={cn(
          'text-3xl font-semibold tracking-tight tabular-nums',
          warn && value > 0 && 'text-destructive',
        )}
      >
        {value}
      </span>
      <span className="text-sm text-muted-foreground">{label}</span>
    </div>
  );
};

export const OverviewPage = () => {
  const { name } = useProfile();
  const firstName = name.split(' ')[0] ?? name;
  const { summary } = useSecuritySummary();
  const { items, vaults } = useVaultData();
  const recentEvents = summary?.events.slice(0, 3) ?? [];
  const pendingInvites = sampleMembers.filter((member) => member.invited).length;
  const peopleCount = sampleMembers.length - pendingInvites;

  return (
    <>
      <PageHeader
        title="Overview"
        description={`Good to see you, ${firstName}.`}
        action={
          <Button asChild>
            <Link to="/vaults">
              <PlusIcon aria-hidden />
              New vault
            </Link>
          </Button>
        }
      />

      <div className="flex flex-col gap-6">
        <Alert title="Sample data" variant="info">
          These numbers and events are examples until vaults and the backend are built.
        </Alert>

        <section aria-labelledby="stats-title" className="flex flex-col gap-3">
          <h2 id="stats-title" className="sr-only">
            Your vaults at a glance
          </h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat value={items?.length ?? 0} label="Items" />
            <Stat value={vaults?.length ?? 0} label="Vaults" />
            <Stat value={sampleStats.weak} label="Weak passwords" warn />
            <Stat value={sampleStats.reused} label="Reused passwords" warn />
          </div>
          <p className="text-sm text-muted-foreground">
            Weak and reused passwords are counted on this device. Nithly never sees them.
          </p>
        </section>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Recent security events</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col">
                {recentEvents.map((event) => (
                  <li
                    key={event.id}
                    className="flex justify-between gap-4 border-t border-divider py-3 first:border-t-0 first:pt-0"
                  >
                    <span>{event.label}</span>
                    <span className="whitespace-nowrap text-muted-foreground">{event.when}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileKeyIcon className="size-5 text-link" aria-hidden />
                <h2>Recovery kit</h2>
              </CardTitle>
              <CardDescription>
                {summary && `Confirmed ${summary.recoveryKitConfirmed}. `}Keep it somewhere safe and
                offline.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="secondary">
                <Link to="/account">Review security</Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UsersIcon className="size-5 text-link" aria-hidden />
                <h2>People</h2>
              </CardTitle>
              <CardDescription>
                {peopleCount} {peopleCount === 1 ? 'person' : 'people'}, {pendingInvites}{' '}
                {pendingInvites === 1 ? 'invite' : 'invites'} pending.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="secondary">
                <Link to="/people">
                  <UserPlusIcon aria-hidden />
                  Invite someone
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
};
