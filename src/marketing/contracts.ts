// Phase 1 browser contract from nithly-server/packages/contracts/src/index.ts.
// Keep these schemas in sync until the contract package is distributed independently.
import { z } from 'zod';

export const apiBase = '/api/v1';
export const id = z.uuid();
const email = z.email().max(254);
const role = z.enum(['owner', 'member']);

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
export const createOrganization = z.strictObject({
  name: z.string().trim().min(2).max(100),
  operationId: id,
});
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
export const seatUsage = z.strictObject({
  limit: z.number().int().positive(),
  occupied: z.number().int().nonnegative(),
  reserved: z.number().int().nonnegative(),
  available: z.number().int().nonnegative(),
});
export const acknowledged = z.strictObject({ ok: z.literal(true) });
