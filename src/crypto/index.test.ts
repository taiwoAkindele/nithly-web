import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertWebCryptoAvailable, CryptoUnavailableError } from './index';

describe('assertWebCryptoAvailable', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('passes when Web Crypto is present', () => {
    expect(() => assertWebCryptoAvailable()).not.toThrow();
  });

  it('fails closed when Web Crypto is missing', () => {
    vi.stubGlobal('crypto', undefined);
    expect(() => assertWebCryptoAvailable()).toThrow(CryptoUnavailableError);
  });
});
