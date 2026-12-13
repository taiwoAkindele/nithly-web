import { Navigate, type RouteObject } from 'react-router';
import { HomeRedirect, RequireSession } from '@/auth/route-guards';
import {
  CantSignInPage,
  NewPasskeyPage,
  RecoveryCodePage,
  SignInPage,
} from '@/pages/auth/signin/SignInPages';
import { SignUpFlow } from '@/pages/auth/signup/signup-flow';
import {
  SignUpConfirmKitPage,
  SignUpDonePage,
  SignUpEmailPage,
  SignUpMasterPasswordPage,
  SignUpPasskeyPage,
  SignUpRecoveryKitPage,
  SignUpVerifyPage,
} from '@/pages/auth/signup/SignUpPages';
import {
  RecoverConfirmKitPage,
  RecoverKeyPage,
  RecoverNewKitPage,
  RecoverNewPasswordPage,
  RecoverVaultFlow,
  UnlockPage,
} from '@/pages/auth/unlock/UnlockPages';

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

/**
 * No route carries an email, code, password or key: those stay in memory (SAD Â§04).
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
  {
    element: <RequireSession status="locked" recipient />,
    hydrateFallbackElement: (
      <p role="status" className="p-6">
        Loading recipient workspace…
      </p>
    ),
    children: [
      {
        path: '/received/unlock',
        lazy: async () => ({
          Component: (await import('@/pages/people/ReceivedPages')).RecipientUnlock,
        }),
      },
    ],
  },
  {
    element: <RequireSession status="unlocked" recipient />,
    hydrateFallbackElement: (
      <p role="status" className="p-6">
        Loading recipient workspace…
      </p>
    ),
    children: [
      {
        path: '/received',
        lazy: async () => ({
          Component: (await import('@/pages/people/ReceivedPages')).RecipientShell,
        }),
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (await import('@/pages/people/ReceivedPages')).ReceivedPage,
            }),
          },
          {
            path: ':shareId/:entryId',
            lazy: async () => ({
              Component: (await import('@/pages/people/ReceivedPages')).ReceivedRecordPage,
            }),
          },
        ],
      },
    ],
  },
  {
    element: <RequireSession status="signed-out" />,
    children: [
      { path: '/signin', element: <SignInPage /> },
      { path: '/signin/help', element: <CantSignInPage /> },
      { path: '/signin/recovery-code', element: <RecoveryCodePage /> },
      {
        path: '/signup',
        element: <SignUpFlow />,
        children: [
          { index: true, element: <SignUpEmailPage /> },
          { path: 'verify', element: <SignUpVerifyPage /> },
          { path: 'passkey', element: <SignUpPasskeyPage /> },
          { path: 'master-password', element: <SignUpMasterPasswordPage /> },
          { path: 'recovery-kit', element: <SignUpRecoveryKitPage /> },
          { path: 'confirm-kit', element: <SignUpConfirmKitPage /> },
          { path: 'done', element: <SignUpDonePage /> },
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
      { path: '/signin/new-passkey', element: <NewPasskeyPage /> },
      { path: '/unlock', element: <UnlockPage /> },
      {
        path: '/unlock/account',
        lazy: async () => ({
          Component: (await import('@/pages/account/LockedAccountPage')).LockedAccountPage,
        }),
      },
      {
        path: '/unlock/recover',
        element: <RecoverVaultFlow />,
        children: [
          { index: true, element: <RecoverKeyPage /> },
          { path: 'new-password', element: <RecoverNewPasswordPage /> },
          { path: 'new-kit', element: <RecoverNewKitPage /> },
          { path: 'confirm-kit', element: <RecoverConfirmKitPage /> },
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
            Loading your workspaceâ€¦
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
