/**
 * SYNTHETIC sample data for the app shell, until vaults, items and the backend
 * exist. Never real people or credentials.
 *
 * Once real data exists, the weak and reused counts are worked out in the
 * browser from unlocked items and never sent or cached (SEC §02).
 */

export type SampleVault = {
  /** Opaque ID, as the API will use (src/api/contracts/ids.ts). Names never go in URLs. */
  id: string;
  name: string;
  itemCount: number;
  sharedWith: number;
};

export type MemberRole = 'Owner' | 'Admin' | 'Member';

export type SampleMember = {
  id: string;
  name: string;
  email: string;
  role: MemberRole;
  invited: boolean;
};

export const sampleProfile = { name: 'Alex Morgan' } as const;

export const sampleVaults: readonly SampleVault[] = [
  { id: '3f6c1a52-8d0e-4c1b-9a77-2b6e1f0d4a11', name: 'Personal', itemCount: 11, sharedWith: 0 },
  { id: '7b2e9c40-5a13-4f6d-8e21-c4d0a9b37e22', name: 'Family', itemCount: 6, sharedWith: 3 },
  { id: 'a91d7e3f-2c64-4b08-b5f1-6e8a2d0c9b33', name: 'Work', itemCount: 5, sharedWith: 2 },
  { id: 'd04b8f61-7e25-4a9c-a3d6-9f1c5b2e8d44', name: 'Travel', itemCount: 2, sharedWith: 0 },
];

export const sampleMembers: readonly SampleMember[] = [
  { id: 'm1', name: 'Alex Morgan', email: 'alex@example.com', role: 'Owner', invited: false },
  { id: 'm2', name: 'Sam Rivera', email: 'sam@example.com', role: 'Admin', invited: false },
  { id: 'm3', name: 'Jordan Lee', email: 'jordan@example.com', role: 'Member', invited: false },
  { id: 'm4', name: 'Priya Shah', email: 'priya@example.com', role: 'Member', invited: true },
];

export const sampleStats = { items: 24, vaults: 4, weak: 3, reused: 2 } as const;

/** Server-observed security events (PRD P-06). IDs only on the server; text is the client's. */
export const sampleSecurityEvents = [
  { id: 'e1', label: 'Signed in, new browser', when: 'Today' },
  { id: 'e2', label: 'Passkey added', when: '3 days ago' },
  { id: 'e3', label: 'Master password changed', when: 'Last month' },
] as const;

export const sampleSecurity = {
  recoveryKitConfirmed: '12 October',
  passkeys: 2,
  sessions: 3,
  masterPasswordChanged: 'Last month',
} as const;

export const initialsOf = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');
