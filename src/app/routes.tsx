import { Outlet, replace, type LoaderFunctionArgs, type RouteObject } from 'react-router';
import { MarketingLayout, PageError } from './layout';
import { AccountSettingsLayout, WorkspaceSettingsLayout } from './settings-layout';

const identity = () => import('@/features/identity/identity');
const organizations = () => import('@/features/workspaces/organizations');
const accountSettings = () => import('@/features/account/account-settings');
const workspaceSettings = () => import('@/features/workspaces/workspace-settings');
const websites = () => import('@/features/websites/websites');
const website = () => import('@/features/websites/website-page');
const forms = () => import('@/features/forms/forms');
const reports = () => import('@/features/reports/reports');

/** Team left workspace settings; keep its earlier address, and its view, working. */
const teamMoved = ({ params, request }: LoaderFunctionArgs) =>
  replace(`/organizations/${params.orgId ?? ''}/team${new URL(request.url).search}`);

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
          {
            index: true,
            lazy: async () => ({ loader: (await organizations()).resolveEntry }),
          },
          {
            path: 'onboarding/workspace',
            lazy: async () => {
              const { OnboardingPage, loadOnboarding, registerOrganization } =
                await organizations();
              return {
                Component: OnboardingPage,
                loader: loadOnboarding,
                action: registerOrganization,
              };
            },
          },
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
              const { SignUpPage, requestSignUp } = await import('@/features/identity/sign-up');
              return { Component: SignUpPage, action: requestSignUp };
            },
          },
          {
            path: 'sign-up/complete',
            lazy: async () => {
              const { CompleteSignUpPage, finishSignUp } =
                await import('@/features/identity/sign-up');
              return {
                Component: CompleteSignUpPage,
                action: finishSignUp,
              };
            },
          },
          {
            path: 'verify-email',
            lazy: async () => {
              const { VerifyEmailPage, verifyEmail } =
                await import('@/features/account/email-verification');
              return { Component: VerifyEmailPage, action: verifyEmail };
            },
          },
          {
            path: 'forgot-password',
            lazy: async () => {
              const { ForgotPasswordPage, requestResetLink } =
                await import('@/features/identity/password-reset');
              return { Component: ForgotPasswordPage, action: requestResetLink };
            },
          },
          {
            path: 'forgot-password/complete',
            lazy: async () => {
              const { CompletePasswordResetPage, confirmResetLink } =
                await import('@/features/identity/password-reset');
              return { Component: CompletePasswordResetPage, action: confirmResetLink };
            },
          },
          {
            path: 'sign-out',
            loader: () => replace('/'),
            lazy: async () => ({ action: (await identity()).signOut }),
          },
          {
            id: 'authenticated',
            shouldRevalidate: ({ currentUrl, nextUrl, formMethod, defaultShouldRevalidate }) =>
              !formMethod &&
              currentUrl.pathname === nextUrl.pathname &&
              currentUrl.search !== nextUrl.search
                ? false
                : defaultShouldRevalidate,
            lazy: async () => {
              const { ApplicationShell, loadApplication } = await import('./application-shell');
              return { Component: ApplicationShell, loader: loadApplication };
            },
            children: [
              {
                path: 'organizations',
                ErrorBoundary: PageError,
                lazy: async () => {
                  const { OrganizationsPage, registerOrganization } = await organizations();
                  return { Component: OrganizationsPage, action: registerOrganization };
                },
              },
              {
                path: 'organizations/:orgId',
                ErrorBoundary: PageError,
                lazy: async () => {
                  const { WorkspaceHome, loadWorkspaceHome } = await organizations();
                  return { Component: WorkspaceHome, loader: loadWorkspaceHome };
                },
              },
              {
                path: 'organizations/:orgId/websites',
                ErrorBoundary: PageError,
                lazy: async () => {
                  const { WebsitesPage, loadWebsites, manageWebsites } = await websites();
                  return { Component: WebsitesPage, loader: loadWebsites, action: manageWebsites };
                },
              },
              {
                path: 'organizations/:orgId/websites/:websiteId',
                ErrorBoundary: PageError,
                lazy: async () => {
                  const { WebsitePage, loadWebsite, manageWebsite } = await website();
                  return { Component: WebsitePage, loader: loadWebsite, action: manageWebsite };
                },
              },
              {
                path: 'organizations/:orgId/forms',
                ErrorBoundary: PageError,
                lazy: async () => {
                  const { FormsPage, loadForms, manageForms } = await forms();
                  return { Component: FormsPage, loader: loadForms, action: manageForms };
                },
              },
              {
                path: 'organizations/:orgId/forms/:formId',
                ErrorBoundary: PageError,
                lazy: async () => {
                  const [{ FormPage }, { loadForm, manageForm }] = await Promise.all([
                    import('@/features/forms/form-page'),
                    import('@/features/forms/form-route'),
                  ]);
                  return { Component: FormPage, loader: loadForm, action: manageForm };
                },
              },
              {
                path: 'organizations/:orgId/contacts',
                ErrorBoundary: PageError,
                lazy: async () => {
                  const [{ ContactsPage }, { loadContacts, manageContacts }] = await Promise.all([
                    import('@/features/contacts/contacts'),
                    import('@/features/contacts/contact-route'),
                  ]);
                  return { Component: ContactsPage, loader: loadContacts, action: manageContacts };
                },
              },
              {
                path: 'organizations/:orgId/contacts/import',
                ErrorBoundary: PageError,
                lazy: async () => {
                  const { ContactImportPage, loadImport, manageImport } =
                    await import('@/features/contacts/contact-import');
                  return { Component: ContactImportPage, loader: loadImport, action: manageImport };
                },
              },
              {
                path: 'organizations/:orgId/contacts/:contactId',
                ErrorBoundary: PageError,
                lazy: async () => {
                  const [{ ContactPage }, { keepsContact, loadContact, manageContact }] =
                    await Promise.all([
                      import('@/features/contacts/contact-page'),
                      import('@/features/contacts/contact-route'),
                    ]);
                  return {
                    Component: ContactPage,
                    loader: loadContact,
                    action: manageContact,
                    shouldRevalidate: keepsContact,
                  };
                },
              },
              {
                path: 'organizations/:orgId/campaigns',
                ErrorBoundary: PageError,
                lazy: async () => {
                  const [{ CampaignsPage }, { keepsCampaigns, loadCampaigns, manageCampaigns }] =
                    await Promise.all([
                      import('@/features/campaigns/campaigns'),
                      import('@/features/campaigns/campaign-route'),
                    ]);
                  return {
                    Component: CampaignsPage,
                    loader: loadCampaigns,
                    action: manageCampaigns,
                    shouldRevalidate: keepsCampaigns,
                  };
                },
              },
              {
                path: 'organizations/:orgId/campaigns/:campaignId',
                ErrorBoundary: PageError,
                lazy: async () => {
                  const [{ CampaignPage }, { keepsCampaigns, loadCampaign }] = await Promise.all([
                    import('@/features/campaigns/campaign-page'),
                    import('@/features/campaigns/campaign-route'),
                  ]);
                  return {
                    Component: CampaignPage,
                    loader: loadCampaign,
                    shouldRevalidate: keepsCampaigns,
                  };
                },
              },
              {
                path: 'organizations/:orgId/automation',
                ErrorBoundary: PageError,
                lazy: async () => {
                  const [
                    { AutomationPage },
                    { keepsAutomation, loadAutomation, manageAutomation },
                  ] = await Promise.all([
                    import('@/features/automation/automation'),
                    import('@/features/automation/automation-route'),
                  ]);
                  return {
                    Component: AutomationPage,
                    loader: loadAutomation,
                    action: manageAutomation,
                    shouldRevalidate: keepsAutomation,
                  };
                },
              },
              {
                path: 'organizations/:orgId/automation/:workflowId',
                ErrorBoundary: PageError,
                lazy: async () => {
                  const [{ WorkflowPage }, { keepsWorkflow, loadWorkflow }] = await Promise.all([
                    import('@/features/automation/workflow-page'),
                    import('@/features/automation/automation-route'),
                  ]);
                  return {
                    Component: WorkflowPage,
                    loader: loadWorkflow,
                    shouldRevalidate: keepsWorkflow,
                  };
                },
              },
              {
                path: 'organizations/:orgId/reports',
                ErrorBoundary: PageError,
                lazy: async () => {
                  const { ReportsPage, loadReports } = await reports();
                  return { Component: ReportsPage, loader: loadReports };
                },
              },
              {
                path: 'organizations/:orgId/team',
                ErrorBoundary: PageError,
                lazy: async () => {
                  const { OrganizationPage, loadOrganization, manageTeam } =
                    await import('@/features/team/team');
                  return {
                    Component: OrganizationPage,
                    loader: loadOrganization,
                    action: manageTeam,
                  };
                },
              },
              {
                path: 'account/profile',
                ErrorBoundary: PageError,
                lazy: async () => {
                  const { AccountProfilePage, loadAccountProfile, saveAccountProfile } =
                    await accountSettings();
                  return {
                    Component: AccountProfilePage,
                    loader: loadAccountProfile,
                    action: saveAccountProfile,
                  };
                },
              },
              {
                path: 'organizations/:orgId/settings',
                Component: WorkspaceSettingsLayout,
                ErrorBoundary: PageError,
                children: [
                  {
                    index: true,
                    lazy: async () => ({
                      loader: (await workspaceSettings()).openWorkspaceSettings,
                    }),
                  },
                  {
                    path: 'general',
                    lazy: async () => {
                      const { WorkspaceGeneralPage, loadWorkspaceGeneral, renameWorkspace } =
                        await workspaceSettings();
                      return {
                        Component: WorkspaceGeneralPage,
                        loader: loadWorkspaceGeneral,
                        action: renameWorkspace,
                      };
                    },
                  },
                  // Team moved to /organizations/:orgId/team; earlier links still arrive.
                  { path: 'team', loader: teamMoved },
                  {
                    path: 'roles',
                    lazy: async () => {
                      const { WorkspaceRolesPage, loadWorkspaceRoles } = await workspaceSettings();
                      return { Component: WorkspaceRolesPage, loader: loadWorkspaceRoles };
                    },
                  },
                  {
                    path: 'email',
                    lazy: async () => {
                      const [{ EmailSettingsPage }, { loadEmailSettings }] = await Promise.all([
                        import('@/features/automation/email-settings'),
                        import('@/features/automation/automation-route'),
                      ]);
                      return { Component: EmailSettingsPage, loader: loadEmailSettings };
                    },
                  },
                  {
                    path: 'privacy',
                    lazy: async () => {
                      const { PrivacyPage, loadPrivacy, savePrivacy } =
                        await import('@/features/privacy/privacy');
                      return { Component: PrivacyPage, loader: loadPrivacy, action: savePrivacy };
                    },
                  },
                  {
                    path: 'personal-data',
                    lazy: async () => {
                      const { PersonalDataPage, loadPersonalData, handlePersonalData } =
                        await import('@/features/privacy/personal-data');
                      return {
                        Component: PersonalDataPage,
                        loader: loadPersonalData,
                        action: handlePersonalData,
                      };
                    },
                  },
                ],
              },
              {
                path: 'account/settings',
                Component: AccountSettingsLayout,
                ErrorBoundary: PageError,
                children: [
                  { index: true, loader: () => replace('/account/settings/security') },
                  // Profile moved to /account/profile; earlier links still arrive.
                  { path: 'profile', loader: () => replace('/account/profile') },
                  {
                    path: 'security',
                    lazy: async () => {
                      const { AccountSecurityPage, loadAccountProfile, saveAccountPassword } =
                        await accountSettings();
                      return {
                        Component: AccountSecurityPage,
                        loader: loadAccountProfile,
                        action: saveAccountPassword,
                      };
                    },
                  },
                  {
                    path: 'preferences',
                    lazy: async () => ({
                      Component: (await accountSettings()).AccountPreferencesPage,
                    }),
                  },
                  // Earlier links to the password page now open Security.
                  { path: 'password', loader: () => replace('/account/settings/security') },
                ],
              },
            ],
          },
          {
            path: 'invitations/:inviteId',
            lazy: async () => {
              const { InvitationPage, loadInvitation, acceptInvitation } =
                await import('@/features/team/invitation');
              return {
                Component: InvitationPage,
                loader: loadInvitation,
                action: acceptInvitation,
              };
            },
          },
          {
            path: 'invitations/:inviteId/respond',
            lazy: async () => {
              const { InvitationResponsePage, respondToInvitation } =
                await import('@/features/team/invitation-response');
              return { Component: InvitationResponsePage, action: respondToInvitation };
            },
          },
          {
            path: 'reply-address',
            lazy: async () => {
              const { ReplyAddressPage, answerReplyRequest } =
                await import('@/features/automation/reply-address-page');
              return { Component: ReplyAddressPage, action: answerReplyRequest };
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
