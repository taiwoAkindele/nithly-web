import { Navigate, useParams, type RouteObject } from 'react-router';
import { HomeRedirect, RequireSession } from '@/auth/route-guards';
import { SignInPage } from '@/pages/auth/signin/SignInPage';
import { UnlockPage } from '@/pages/auth/unlock/UnlockPage';

/** The less common auth screens load when first opened; sign-in and unlock are in the entry. */
const signInPages = () => import('@/pages/auth/signin/SignInPages');
const signUpPages = () => import('@/pages/auth/signup/SignUpPages');
const recoverPages = () => import('@/pages/auth/unlock/UnlockPages');

/** The design-system reference is a development tool; production builds leave it out. */
const devOnlyRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: '/style-reference',
        lazy: async () => {
          const { StyleReferencePage } = await import('@/pages/style-reference/StyleReferencePage');
          return { Component: StyleReferencePage };
        },
      },
    ]
  : [];

const ReceivedRedirect = () => {
  const { shareId = '', entryId = '' } = useParams();
  return (
    <Navigate
      to={`/people/shared-with-me/${encodeURIComponent(shareId)}/${encodeURIComponent(entryId)}`}
      replace
    />
  );
};

/**
 * No route carries an email, code, password or key: those stay in memory (SAD §04).
 * Vaults and items appear by opaque ID only, never by name.
 */
export const routes: RouteObject[] = [
  { path: '/', element: <HomeRedirect /> },
  {
    path: '/demo/invitation/:inviteId',
    lazy: async () => ({
      Component: (await import('@/pages/people/InvitationPage')).InvitationPage,
    }),
    hydrateFallbackElement: (
      <p role="status" className="p-6">
        Opening demo invitation…
      </p>
    ),
  },
  // Received information moved into People (Step 3F). Old links still land in the right place.
  { path: '/received', element: <Navigate to="/people/shared-with-me" replace /> },
  { path: '/received/unlock', element: <Navigate to="/" replace /> },
  { path: '/received/:shareId/:entryId', element: <ReceivedRedirect /> },
  {
    element: <RequireSession status="signed-out" />,
    hydrateFallbackElement: (
      <p role="status" className="p-6 text-muted-foreground">
        Loading…
      </p>
    ),
    children: [
      { path: '/signin', element: <SignInPage /> },
      {
        path: '/signin/help',
        lazy: async () => ({ Component: (await signInPages()).CantSignInPage }),
      },
      {
        path: '/signin/recovery-code',
        lazy: async () => ({ Component: (await signInPages()).RecoveryCodePage }),
      },
      {
        path: '/signup',
        lazy: async () => ({
          Component: (await import('@/pages/auth/signup/signup-flow')).SignUpFlow,
        }),
        children: [
          { index: true, lazy: async () => ({ Component: (await signUpPages()).SignUpEmailPage }) },
          {
            path: 'verify',
            lazy: async () => ({ Component: (await signUpPages()).SignUpVerifyPage }),
          },
          {
            path: 'passkey',
            lazy: async () => ({ Component: (await signUpPages()).SignUpPasskeyPage }),
          },
          {
            path: 'master-password',
            lazy: async () => ({ Component: (await signUpPages()).SignUpMasterPasswordPage }),
          },
          {
            path: 'recovery-kit',
            lazy: async () => ({ Component: (await signUpPages()).SignUpRecoveryKitPage }),
          },
          {
            path: 'confirm-kit',
            lazy: async () => ({ Component: (await signUpPages()).SignUpConfirmKitPage }),
          },
          { path: 'done', lazy: async () => ({ Component: (await signUpPages()).SignUpDonePage }) },
        ],
      },
    ],
  },
  {
    element: <RequireSession status="locked" />,
    hydrateFallbackElement: (
      <p role="status" className="p-6 text-muted-foreground">
        Loading account settings…
      </p>
    ),
    children: [
      {
        path: '/signin/new-passkey',
        lazy: async () => ({ Component: (await signInPages()).NewPasskeyPage }),
      },
      { path: '/unlock', element: <UnlockPage /> },
      {
        path: '/unlock/account',
        lazy: async () => ({
          Component: (await import('@/pages/account/LockedAccountPage')).LockedAccountPage,
        }),
      },
      {
        path: '/unlock/recover',
        lazy: async () => ({ Component: (await recoverPages()).RecoverVaultFlow }),
        children: [
          { index: true, lazy: async () => ({ Component: (await recoverPages()).RecoverKeyPage }) },
          {
            path: 'new-password',
            lazy: async () => ({ Component: (await recoverPages()).RecoverNewPasswordPage }),
          },
          {
            path: 'new-kit',
            lazy: async () => ({ Component: (await recoverPages()).RecoverNewKitPage }),
          },
          {
            path: 'confirm-kit',
            lazy: async () => ({ Component: (await recoverPages()).RecoverConfirmKitPage }),
          },
          {
            path: 'lost',
            lazy: async () => ({ Component: (await recoverPages()).RecoverLostPage }),
          },
        ],
      },
    ],
  },
  {
    element: <RequireSession status="unlocked" />,
    children: [
      {
        lazy: async () => ({ Component: (await import('@/layouts/app-shell')).AppShell }),
        hydrateFallbackElement: (
          <p role="status" className="p-6 text-muted-foreground">
            Loading your workspace…
          </p>
        ),
        children: [
          {
            path: '/overview',
            lazy: async () => ({
              Component: (await import('@/pages/overview/OverviewPage')).OverviewPage,
            }),
          },
          {
            path: '/documents',
            lazy: async () => ({
              Component: (await import('@/pages/documents/DocumentPages')).DocumentsPage,
            }),
          },
          {
            path: '/documents/:recordId',
            lazy: async () => ({
              Component: (await import('@/pages/documents/DocumentPages')).DocumentPage,
            }),
          },
          {
            path: '/documents/from-files',
            lazy: async () => ({
              Component: (await import('@/pages/documents/DocumentsFromFilesPage'))
                .DocumentsFromFilesPage,
            }),
          },
          {
            path: '/assets',
            lazy: async () => ({
              Component: (await import('@/pages/records/RecordPages')).AssetsPage,
            }),
          },
          {
            path: '/assets/:recordId',
            lazy: async () => ({
              Component: (await import('@/pages/records/RecordPages')).AssetPage,
            }),
          },
          {
            path: '/reminders',
            lazy: async () => ({
              Component: (await import('@/pages/reminders/RemindersPage')).RemindersPage,
            }),
          },
          {
            path: '/preparation',
            lazy: async () => ({
              Component: (await import('@/pages/preparation/PreparationPages')).PreparationLayout,
            }),
            children: [
              { index: true, element: <Navigate to="instructions" replace /> },
              {
                path: 'instructions',
                lazy: async () => ({
                  Component: (await import('@/pages/preparation/PreparationPages'))
                    .InstructionsPage,
                }),
              },
              {
                path: 'instructions/new',
                lazy: async () => ({
                  Component: (await import('@/pages/preparation/InstructionPages'))
                    .NewInstructionPage,
                }),
              },
              {
                path: 'instructions/:recordId',
                lazy: async () => ({
                  Component: (await import('@/pages/preparation/InstructionPages')).InstructionPage,
                }),
              },
              {
                path: 'packets',
                lazy: async () => ({
                  Component: (await import('@/pages/preparation/PreparationPages')).PacketsPage,
                }),
              },
              {
                path: 'packets/new',
                lazy: async () => ({
                  Component: (await import('@/pages/preparation/PacketPages')).NewPacketPage,
                }),
              },
              {
                path: 'packets/:recordId',
                lazy: async () => ({
                  Component: (await import('@/pages/preparation/PacketPages')).PacketPage,
                }),
              },
            ],
          },
          {
            path: '/vaults',
            lazy: async () => ({
              Component: (await import('@/pages/vaults/VaultsPages')).VaultsPage,
            }),
          },
          {
            path: '/passwords',
            lazy: async () => ({
              Component: (await import('@/pages/vaults/PasswordsPage')).PasswordsPage,
            }),
          },
          {
            path: '/passwords/review',
            lazy: async () => ({
              Component: (await import('@/pages/vaults/PasswordsPage')).PasswordReviewPage,
            }),
          },
          {
            path: '/vaults/:vaultId',
            lazy: async () => ({
              Component: (await import('@/pages/vaults/VaultsPages')).VaultPage,
            }),
          },
          {
            path: '/vaults/:vaultId/items/:itemId',
            lazy: async () => ({
              Component: (await import('@/pages/vaults/ItemPage')).ItemPage,
            }),
          },
          {
            path: '/import',
            lazy: async () => ({
              Component: (await import('@/pages/import/ImportPage')).ImportPage,
            }),
          },
          {
            path: '/people',
            lazy: async () => ({
              Component: (await import('@/pages/people/PeoplePage')).PeoplePage,
            }),
          },
          ...['/people/shared-by-me', '/people/shared-with-me'].map((path) => ({
            path,
            lazy: async () => ({
              Component: (await import('@/pages/people/PeoplePage')).PeoplePage,
            }),
          })),
          {
            path: '/people/shared-with-me/:shareId/:entryId',
            lazy: async () => ({
              Component: (await import('@/pages/people/ReceivedPages')).ReceivedRecordPage,
            }),
          },
          {
            path: '/people/share',
            lazy: async () => ({ Component: (await import('@/pages/people/SharePage')).SharePage }),
          },
          {
            path: '/account',
            lazy: async () => ({
              Component: (await import('@/pages/account/AccountPage')).AccountPage,
            }),
          },
          {
            path: '/welcome',
            lazy: async () => ({
              Component: (await import('@/pages/overview/WelcomePage')).WelcomePage,
            }),
          },
          {
            path: '/account/export',
            lazy: async () => ({
              Component: (await import('@/pages/account/ExportPage')).ExportPage,
            }),
          },
          {
            path: '/account/plan',
            lazy: async () => ({ Component: (await import('@/pages/account/PlanPage')).PlanPage }),
          },
          {
            path: '/account/reminder-notifications',
            lazy: async () => ({
              Component: (await import('@/pages/account/ReminderNotificationsPage'))
                .ReminderNotificationsPage,
            }),
          },
        ],
      },
    ],
  },
  ...devOnlyRoutes,
  { path: '*', element: <Navigate to="/" replace /> },
];
