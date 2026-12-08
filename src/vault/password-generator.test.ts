import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHARACTER_SETS, generatePassword } from './password-generator';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('generatePassword', () => {
  it('makes a password of the chosen length from the chosen characters only', () => {
    const password = generatePassword({ length: 32, sets: ['digits'] });
    expect(password).toHaveLength(32);
    expect([...password].every((character) => CHARACTER_SETS.digits.includes(character))).toBe(
      true,
    );
  });

  it('includes at least one character from every chosen set', () => {
    for (let run = 0; run < 50; run += 1) {
      const password = generatePassword({
        length: 8,
        sets: ['lowercase', 'uppercase', 'digits', 'symbols'],
      });
      for (const set of Object.values(CHARACTER_SETS)) {
        expect([...password].some((character) => set.includes(character))).toBe(true);
      }
    }
  });

  it('uses crypto.getRandomValues, never Math.random', () => {
    const getRandomValues = vi.spyOn(crypto, 'getRandomValues');
    const mathRandom = vi.spyOn(Math, 'random');
    generatePassword({ length: 16, sets: ['lowercase'] });
    expect(getRandomValues).toHaveBeenCalled();
    expect(mathRandom).not.toHaveBeenCalled();
  });

  it('refuses no character sets and lengths out of range', () => {
    expect(() => generatePassword({ length: 16, sets: [] })).toThrow();
    expect(() => generatePassword({ length: 7, sets: ['digits'] })).toThrow();
    expect(() => generatePassword({ length: 65, sets: ['digits'] })).toThrow();
  });
});
