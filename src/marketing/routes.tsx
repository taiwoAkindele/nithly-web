import { Outlet, replace, type RouteObject } from 'react-router';
import { MarketingLayout, PageError } from './layout';

const identity = () => import('./identity');
const organizations = () => import('./organizations');

export const marketingRoutes: RouteObject[] = [
  {
    Component: MarketingLayout,
    HydrateFallback: () => (
      <p role="status" className="p-6">
        Loading Nithly…
      </p>
    ),
    children: [
      {
        Component: Outlet,
        ErrorBoundary: PageError,
        children: [
          { index: true, loader: () => replace('/organizations') },
          {
            path: 'sign-in',
            lazy: async () => {
              const { SignInPage, startSignIn } = await identity();
              return { Component: SignInPage, action: startSignIn };
            },
          },
          {
            path: 'sign-up',
            lazy: async () => {
              const { SignUpPage, requestSignUp } = await import('./sign-up');
              return { Component: SignUpPage, action: requestSignUp };
            },
          },
          {
            path: 'sign-up/complete',
            lazy: async () => {
              const { CompleteSignUpPage, finishSignUp } = await import('./sign-up');
              return { Component: CompleteSignUpPage, action: finishSignUp };
            },
          },
          {
            path: 'forgot-password',
            lazy: async () => {
              const { ForgotPasswordPage, requestResetLink } = await import('./password-reset');
              return { Component: ForgotPasswordPage, action: requestResetLink };
            },
          },
          {
            path: 'forgot-password/complete',
            lazy: async () => {
              const { CompletePasswordResetPage, confirmResetLink } =
                await import('./password-reset');
              return { Component: CompletePasswordResetPage, action: confirmResetLink };
            },
          },
          {
            path: 'sign-out',
            loader: () => replace('/organizations'),
            lazy: async () => ({ action: (await identity()).signOut }),
          },
          {
            path: 'organizations',
            lazy: async () => {
              const { OrganizationsPage, loadOrganizations, registerOrganization } =
                await organizations();
              return {
                Component: OrganizationsPage,
                loader: loadOrganizations,
                action: registerOrganization,
              };
            },
          },
          {
            path: 'organizations/:orgId',
            lazy: async () => {
              const { OrganizationPage, loadOrganization, manageTeam } = await organizations();
              return { Component: OrganizationPage, loader: loadOrganization, action: manageTeam };
            },
          },
          {
            path: 'invitations/:inviteId',
            lazy: async () => {
              const { InvitationPage, loadInvitation, acceptInvitation } =
                await import('./invitation');
              return {
                Component: InvitationPage,
                loader: loadInvitation,
                action: acceptInvitation,
              };
            },
          },
          {
            path: '*',
            loader: () => {
              throw new Response(null, { status: 404 });
            },
          },
        ],
      },
    ],
  },
];
