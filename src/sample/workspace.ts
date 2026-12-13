/**
 * SYNTHETIC sample data for the app shell, until vaults, items and the backend
 * exist. Never real people or credentials.
 */

export type SampleVault = {
  /** Opaque ID, as the API will use (src/api/contracts/ids.ts). Names never go in URLs. */
  id: string;
  name: string;
};

export const sampleVaults: readonly SampleVault[] = [
  { id: '3f6c1a52-8d0e-4c1b-9a77-2b6e1f0d4a11', name: 'Personal' },
  { id: '7b2e9c40-5a13-4f6d-8e21-c4d0a9b37e22', name: 'Family' },
  { id: 'a91d7e3f-2c64-4b08-b5f1-6e8a2d0c9b33', name: 'Work' },
  { id: 'd04b8f61-7e25-4a9c-a3d6-9f1c5b2e8d44', name: 'Travel' },
];

export const initialsOf = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');
