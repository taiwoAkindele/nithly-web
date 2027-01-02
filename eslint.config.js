import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', 'coverage/**', 'e2e/.state/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Browser tests run in Node and drive the browser.
    files: ['e2e/**/*.ts', 'playwright.config.ts', 'scripts/**/*.mjs'],
    languageOptions: { globals: globals.node },
    rules: { '@typescript-eslint/consistent-type-imports': 'error' },
  },
  {
    // Served as it is, before the styles: a classic script.
    files: ['public/**/*.js'],
    languageOptions: { globals: globals.browser, sourceType: 'script' },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Use Web Crypto for security-sensitive randomness.
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use Web Crypto for randomness.' },
      ],
      // Keep dashboard session and customer data out of browser storage.
      'no-restricted-syntax': [
        'error',
        {
          selector: 'MemberExpression[object.name=/^(localStorage|sessionStorage|indexedDB)$/]',
          message: 'Do not persist dashboard data in browser storage.',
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
          message: 'Do not persist dashboard data in browser storage.',
        },
      ],
    },
  },
  {
    // The API is reached through the single transport (src/api/transport.ts) only.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/api/transport.ts', 'src/**/*.test.{ts,tsx}', 'src/test/**'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'Reach the API through src/api/transport.ts.' },
      ],
    },
  },
  {
    // Shared layers serve every feature, so they depend on none of them, nor on the app shell.
    files: ['src/api/**', 'src/components/**', 'src/hooks/**', 'src/layouts/**', 'src/lib/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/features/**', '@/app/**'],
              message: 'Shared code does not depend on features or the app shell.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/api/contracts/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['react', 'react-dom', 'react/*', 'react-dom/*'] },
            {
              group: ['@/features/**', '@/app/**'],
              message: 'Shared code does not depend on features or the app shell.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['vite.config.ts'],
    languageOptions: { globals: globals.node },
  },
);
