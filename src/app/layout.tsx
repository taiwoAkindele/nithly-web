import {
  Link,
  Outlet,
  isRouteErrorResponse,
  useRouteError,
  useRouteLoaderData,
} from 'react-router';
import { Logo } from '@/components/logo';
import { SkipLink } from '@/components/skip-link';
import { ThemeSwitch } from '@/components/theme-switch';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/hooks/use-theme';
import { PageHeader } from '@/layouts/page-header';
import { ApiFailure } from '@/api/transport';

export const RequestError = ({
  message,
  requestId,
}: {
  message: string;
  requestId?: string | undefined;
}) => (
  <Alert title={message} variant="danger">
    {requestId && <p className="break-all text-xs">Request ID {requestId}</p>}
  </Alert>
);

const PublicLayout = () => {
  const [theme, setTheme] = useTheme();

  return (
    <>
      <header className="border-b border-divider bg-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/" aria-label="Nithly home">
            <Logo />
          </Link>
          <ThemeSwitch theme={theme} setTheme={setTheme} />
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        data-slot="main"
        className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12"
      >
        <Outlet />
      </main>
    </>
  );
};

export const MarketingLayout = () => {
  const application = useRouteLoaderData('authenticated');
  return (
    <>
      <SkipLink />
      {application ? <Outlet /> : <PublicLayout />}
    </>
  );
};

export const PageError = () => {
  const error = useRouteError();
  const status = error instanceof ApiFailure || isRouteErrorResponse(error) ? error.status : 500;
  const unavailable = status === 403 || status === 404;
  const title = unavailable ? 'Page unavailable' : 'Something went wrong';
  const message = unavailable
    ? 'This page is unavailable to your account.'
    : 'Nithly could not load this page. Try again.';

  return (
    <div className="max-w-xl space-y-4">
      <PageHeader title={title} />
      <RequestError
        message={message}
        requestId={error instanceof ApiFailure ? error.requestId : undefined}
      />
      {unavailable ? (
        <div className="flex flex-wrap gap-2">
          {/* / opens the last workspace the account can still reach. */}
          <Button asChild>
            <Link to="/">Go to my workspace</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link to="/organizations">All workspaces</Link>
          </Button>
        </div>
      ) : (
        <Button onClick={() => window.location.reload()}>Try again</Button>
      )}
    </div>
  );
};
