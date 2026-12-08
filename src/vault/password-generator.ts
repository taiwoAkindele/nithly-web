/**
 * Generates passwords on this device (PRD P-05). Randomness comes only from
 * crypto.getRandomValues (SEC §03), and nothing generated is sent anywhere.
 */

export const CHARACTER_SETS = {
  lowercase: 'abcdefghijkmnopqrstuvwxyz',
  uppercase: 'ABCDEFGHJKLMNPQRSTUVWXYZ',
  digits: '23456789',
  symbols: '!#$%&*+-=?@^_~',
} as const;

export type CharacterSet = keyof typeof CHARACTER_SETS;

export const ALL_CHARACTER_SETS = Object.keys(CHARACTER_SETS) as CharacterSet[];

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 64;
export const DEFAULT_PASSWORD_LENGTH = 20;

export type GeneratorOptions = {
  length: number;
  sets: readonly CharacterSet[];
};

/**
 * A uniformly random whole number from 0 up to, but not including, `limit`.
 * Values that would bias the result are drawn again (rejection sampling).
 */
const randomBelow = (limit: number): number => {
  const range = 2 ** 32;
  const unbiasedLimit = range - (range % limit);
  const buffer = new Uint32Array(1);

  for (;;) {
    crypto.getRandomValues(buffer);
    const value = buffer[0] ?? 0;
    if (value < unbiasedLimit) return value % limit;
  }
};

const pick = (characters: string): string => characters.charAt(randomBelow(characters.length));

/** Shuffles in place with Fisher–Yates, using the same unbiased randomness. */
const shuffle = (characters: string[]): string[] => {
  for (let index = characters.length - 1; index > 0; index -= 1) {
    const swapWith = randomBelow(index + 1);
    const current = characters[index] ?? '';
    characters[index] = characters[swapWith] ?? '';
    characters[swapWith] = current;
  }
  return characters;
};

/**
 * Builds a password with at least one character from every chosen set.
 * Look-alike characters (0, O, 1, l, I) are left out so it is easier to type.
 */
export const generatePassword = ({ length, sets }: GeneratorOptions): string => {
  if (sets.length === 0) throw new Error('Choose at least one kind of character.');
  if (length < Math.max(MIN_PASSWORD_LENGTH, sets.length) || length > MAX_PASSWORD_LENGTH) {
    throw new Error(`Length must be ${MIN_PASSWORD_LENGTH}–${MAX_PASSWORD_LENGTH}.`);
  }

  const pool = sets.map((set) => CHARACTER_SETS[set]).join('');
  const oneOfEach = sets.map((set) => pick(CHARACTER_SETS[set]));
  const rest = Array.from({ length: length - oneOfEach.length }, () => pick(pool));

  return shuffle([...oneOfEach, ...rest]).join('');
};
