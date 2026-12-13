import type { AccountId } from '@/accounts/directory';
import type { FileFormat } from '@/attachments/model';
import type { Profile } from '@/auth/session';
import type { RecordRef } from '@/records/model';

/**
 * The signed-in account asking. Every operation checks that this sign-in is
 * still active and that the account owns, or was granted, what it asks for.
 */
export type Actor = { id: AccountId; sessionId: string; profile: Profile; signal: AbortSignal };
export type ContactInput = { name: string; email: string; relationship: string };
/**
 * One account's private trusted-person designation. `accountId` is the other
 * person's own account, set once an invitation was accepted or the two
 * accounts are already connected. Designations are one-way: nothing here is
 * added to the other person's contacts.
 */
export type Contact = ContactInput & {
  id: string;
  ownerId: AccountId;
  revision: number;
  accountId?: AccountId;
};
export type Invitation = {
  id: string;
  contactId: string;
  ownerId: AccountId;
  email: string;
  sender: string;
  expiresAt: number;
  state: 'pending' | 'accepted' | 'declined' | 'cancelled';
};
/** A connected account as the designating owner sees it, and whether sharing with it is ready. */
export type Recipient = { id: AccountId; profile: Profile; generation: number; ready: boolean };
export type ContactView = Contact & {
  invitation?: (Omit<Invitation, 'state'> & { state: Invitation['state'] | 'expired' }) | undefined;
  recipient?: Recipient | undefined;
};

export type DisclosedKind = Exclude<RecordRef['kind'], 'credential'>;
export type FileChoice = { attachmentId: string; versionId: string };
export type Selection = {
  source: RecordRef;
  files: readonly FileChoice[];
  location?: true;
  reference?: true;
  reviewed?: true;
  packet?: string;
};
export type Update = { shareId: string; entryId: string; mode: 'replace' | 'keep' };
export type Draft = {
  contactId: string;
  selections: readonly Selection[];
  expiresAt?: number;
  update?: Update;
};

export type FieldValue = { label: string; value: string; sensitive?: true };
export type Snapshot = {
  revision: string;
  kind: DisclosedKind;
  title: string;
  category?: string;
  fields: readonly FieldValue[];
};
export type SharedFile = {
  id: string;
  label: string;
  number: number;
  format: FileFormat;
  size: number;
};
export type Entry = {
  id: string;
  source: RecordRef;
  snapshot: Snapshot;
  selection: Selection;
  files: readonly (SharedFile & FileChoice)[];
  parentId?: string;
  ended?: 'moved' | 'deleted' | 'revoked';
};
export type Share = {
  id: string;
  /** The account that issued the share, and whose workspace holds the sources. */
  issuerId: AccountId;
  contactId: string;
  /** The recipient's own account. */
  recipientId: AccountId;
  recipient: Profile;
  sender: string;
  recipientGeneration: number;
  issuedAt: number;
  expiresAt?: number;
  revision: number;
  entries: readonly Entry[];
};
export type ShareStatus =
  'active' | 'partial' | 'expired' | 'verification required' | 'revoked' | 'moved' | 'deleted';
export type SharedRecord = {
  id: string;
  shareId: string;
  sender: string;
  expiresAt?: number;
  snapshot: Omit<Snapshot, 'revision'>;
  files: readonly SharedFile[];
  members: readonly { id: string; title: string; kind: DisclosedKind }[];
};
export type ErrorCode =
  'unavailable' | 'invalid' | 'conflict' | 'duplicate' | 'verification' | 'review' | 'capacity';
export type Result<T> = { ok: true; value: T } | { ok: false; error: ErrorCode };
export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = (error: ErrorCode): Result<never> => ({ ok: false, error });
export const errorText: Record<ErrorCode, string> = {
  unavailable: 'This information is no longer available.',
  invalid: 'Check the selected information and try again.',
  conflict:
    'Something changed while you were reviewing. Review the current information and try again.',
  duplicate: 'This information is already set up.',
  verification: 'This recipient needs to be ready for sharing.',
  review: 'Review the selected instruction text and packet purposes before continuing.',
  capacity: 'This demo has reached its sharing limit.',
};
