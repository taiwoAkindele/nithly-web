// Phase 1 browser contract from nithly-server/packages/contracts/src/index.ts.
// Keep these schemas in sync until the contract package is distributed independently.
import { z } from 'zod';

export const apiBase = '/api/v1';
export const id = z.uuid();
const email = z.email().max(254);
const role = z.enum(['owner', 'member']);

const directoryQuery = z.strictObject({
  q: z.string().trim().max(100).default(''),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const memberPageQuery = directoryQuery.extend({
  role: role.optional(),
  sort: z.enum(['name', 'email', 'role', 'joinedAt']).default('name'),
  direction: z.enum(['asc', 'desc']).default('asc'),
});

export const invitationStatus = z.enum(['pending', 'accepted', 'rejected', 'cancelled', 'expired']);
export const invitationPageQuery = directoryQuery.extend({
  status: z.union([invitationStatus, z.literal('all')]).default('pending'),
  sort: z.enum(['email', 'sentAt', 'expiresAt']).default('sentAt'),
  direction: z.enum(['asc', 'desc']).default('desc'),
});

const pageOf = <Row extends z.ZodType>(row: Row) =>
  z.strictObject({
    items: z.array(row),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    pageSize: z.number().int().min(1).max(100),
  });

export const memberDirectoryRow = z.strictObject({
  id,
  email,
  role,
  name: z.string().min(1).nullable(),
  joinedAt: z.iso.datetime().nullable(),
});

export const invitationDirectoryRow = z.strictObject({
  id,
  email,
  role: z.literal('member'),
  status: invitationStatus,
  inviter: z.string().min(1).nullable(),
  sentAt: z.iso.datetime().nullable(),
  expiresAt: z.iso.datetime(),
  delivery: z.enum(['sending', 'sent', 'failed']).nullable(),
});

export const memberPage = pageOf(memberDirectoryRow);
export const invitationPage = pageOf(invitationDirectoryRow);

export type MemberPageQuery = z.infer<typeof memberPageQuery>;
export type InvitationPageQuery = z.infer<typeof invitationPageQuery>;
export type MemberDirectoryRow = z.infer<typeof memberDirectoryRow>;
export type InvitationDirectoryRow = z.infer<typeof invitationDirectoryRow>;

export const apiError = z.strictObject({
  code: z.enum([
    'bad_request',
    'validation_failed',
    'unauthenticated',
    'forbidden',
    'not_found',
    'conflict',
    'request_too_large',
    'rate_limited',
    'unavailable',
    'internal',
  ]),
  message: z.string(),
  requestId: id,
  fields: z.record(z.string(), z.string()).optional(),
});

const accountEmail = email.trim().toLowerCase();
export const minNewPasswordLength = 15;
export const maxPasswordLength = 128;
const newPassword = z.string().min(minNewPasswordLength).max(maxPasswordLength);

export const passwordSignIn = z.strictObject({
  email: accountEmail,
  password: z.string().min(1).max(maxPasswordLength),
});
export const requestRegistrationLink = z.strictObject({
  email: accountEmail,
  inviteId: id.optional(),
});
export const confirmRegistrationLink = z.strictObject({
  token: z.base64url().length(43),
  password: newPassword,
});
export const completedRegistration = z.strictObject({
  ok: z.literal(true),
  inviteId: id.optional(),
});
export const requestPasswordReset = z.strictObject({
  email: accountEmail,
  inviteId: id.optional(),
});
export const confirmPasswordReset = confirmRegistrationLink;
export const completedPasswordReset = completedRegistration;
export const session = z.strictObject({
  user: z.strictObject({ id, email }),
  expiresAt: z.iso.datetime(),
  invitationPending: z.boolean(),
});
export const updateAccountProfile = z.strictObject({
  firstName: z.string().trim().max(80),
  lastName: z.string().trim().max(80),
});
export const accountProfile = updateAccountProfile.extend({
  id,
  email,
  emailVerifiedAt: z.iso.datetime().nullable(),
  canChangePassword: z.boolean(),
});
export const changeAccountPassword = z.strictObject({
  currentPassword: passwordSignIn.shape.password,
  newPassword: confirmRegistrationLink.shape.password,
});
export const createOrganization = z.strictObject({
  name: z.string().trim().min(2).max(100),
  operationId: id,
});
export const renameOrganization = createOrganization.pick({ name: true });
export const workspacePreference = z.strictObject({ organizationId: id.nullable() });
export const setWorkspacePreference = z.strictObject({ organizationId: id });
export const organization = z.strictObject({ id, name: z.string(), role });
export const organizations = z.array(organization);
export const members = z.array(z.strictObject({ id, email, role }));
export const inviteMember = z.strictObject({ email: accountEmail });
export const invitation = z.strictObject({ id, email, expiresAt: z.iso.datetime() });
export const invitations = z.array(invitation);
export const createdInvitation = invitation.extend({ url: z.url(), delivered: z.boolean() });
export const invitationPreview = z.strictObject({
  organizationName: z.string(),
  expiresAt: z.iso.datetime(),
});
export const invitationProof = confirmRegistrationLink.pick({ token: true });
export const invitationResponsePreview = invitationPreview.extend({
  passwordMode: z.enum(['new', 'existing']),
});
export const joinInvitedOrganization = z.discriminatedUnion('mode', [
  confirmRegistrationLink.extend({ mode: z.literal('new') }),
  invitationProof.extend({
    mode: z.literal('existing'),
    password: passwordSignIn.shape.password,
  }),
]);
export const seatUsage = z.strictObject({
  limit: z.number().int().positive(),
  occupied: z.number().int().nonnegative(),
  reserved: z.number().int().nonnegative(),
  available: z.number().int().nonnegative(),
});
export const acknowledged = z.strictObject({ ok: z.literal(true) });
