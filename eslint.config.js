import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', 'coverage/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // SEC §02: randomness only from Web Crypto.
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use crypto.getRandomValues (SEC §02).' },
      ],
      // SEC §06: no browser persistence of vault data.
      'no-restricted-syntax': [
        'error',
        {
          selector: 'MemberExpression[object.name=/^(localStorage|sessionStorage|indexedDB)$/]',
          message: 'No browser persistence of vault data (SEC §06).',
        },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // Approved exception (theme preference only): src/lib/theme.ts may use localStorage
    // to store the literal "dark" or "light". sessionStorage and IndexedDB stay banned.
    files: ['src/lib/theme.ts', 'src/lib/theme.test.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'MemberExpression[object.name=/^(sessionStorage|indexedDB)$/]',
          message: 'No browser persistence of vault data (SEC §06).',
        },
      ],
    },
  },
  {
    // SAD §01: the crypto module stays independent of React and UI code.
    files: ['src/crypto/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-dom', 'react/*'],
              message: 'Keep src/crypto framework-free.',
            },
            { group: ['../*', '!../crypto/*'], message: 'src/crypto must not import app code.' },
          ],
        },
      ],
    },
  },
  {
    files: ['src/api/contracts/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['react', 'react-dom', 'react/*', '../../crypto*'] }] },
      ],
    },
  },
  {
    files: ['vite.config.ts', 'bench/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
);
