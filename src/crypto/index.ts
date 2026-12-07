/**
 * Client-side cryptography (src/crypto)
 *
 * Intentionally empty of cryptography. SEC §02-§03 and §07 require the key
 * hierarchy, KDF parameters, nonce strategy, wire format and library choices
 * to pass independent review (release R0) before any of it is implemented.
 *
 * Rules for this module once work starts:
 * - Wrap Web Crypto and a reviewed Argon2id WASM build; implement nothing from scratch.
 * - No dependency on React or UI code; keep it framework-free (SAD §01).
 * - Key handles live in a dedicated worker where practical; never return raw keys to UI code.
 * - Randomness only from crypto.getRandomValues / generateKey. Never Math.random.
 */

export class CryptoUnavailableError extends Error {
  override readonly name = 'CryptoUnavailableError';
}

/** Fails closed if the runtime lacks a secure Web Crypto implementation. */
export const assertWebCryptoAvailable = (): void => {
  const webCrypto = globalThis.crypto as Crypto | undefined;
  if (!webCrypto || typeof webCrypto.getRandomValues !== 'function' || !webCrypto.subtle) {
    throw new CryptoUnavailableError(
      'Web Crypto is unavailable. The vault requires a secure context (HTTPS or localhost).',
    );
  }
};
