import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test';
import { apiOrigin } from './e2e/stack';

/**
 * Two modes.
 *
 * Local (the default): end-to-end browser tests against an isolated stack, the api-e2e, mongo-e2e
 * and mailpit-e2e services of nithly-server's compose file (profile e2e), started and seeded by
 * global setup with synthetic data only. The dashboard is built for that stack's API and served
 * by vite preview on its own port, so the browser calls the API on another origin, as deployed.
 *
 * Deployed (E2E_TARGET=deployed): a deployed dashboard, API and forms host, reached only as a user
 * would. Nothing is started, seeded or reset; the target is checked before anything signs in, and
 * the run removes only its own records. See docs/deployed-testing.md.
 */
const deployed = process.env['E2E_TARGET'] === 'deployed';
const dashboard = 'http://localhost:5180';

const sizes = {
  desktop: { viewport: { width: 1280, height: 800 } },
  tablet: { viewport: { width: 820, height: 1180 }, hasTouch: true },
  phone: { ...devices['Pixel 7'] },
} as const;

/**
 * The test plays the business's website itself, on an address Chromium treats as public, and the
 * form host is localhost; Chromium blocks a public page from framing a local one. Real sites and
 * the real form host are both public, so this is a test-only setting.
 */
const localForms = '--disable-features=LocalNetworkAccessChecks';

/**
 * The browsers a business's visitors use, as engines and emulated screens. WebKit here isn't
 * Safari and an emulated phone isn't one: real devices are checked by hand.
 */
const chromium = (device: (typeof devices)[string]) => ({
  ...device,
  launchOptions: {
    // What a page sends as it closes carries the browser's own name, not the emulated one, and
    // headless Chromium's is refused as automated.
    args: [localForms, `--user-agent=${device.userAgent}`],
  },
});
const visitors = {
  'chromium desktop': chromium(devices['Desktop Chrome']),
  'chromium phone': chromium(devices['Pixel 7']),
  'firefox desktop': { ...devices['Desktop Firefox'], launchOptions: { args: [] } },
  'webkit desktop': { ...devices['Desktop Safari'], launchOptions: { args: [] } },
  'webkit phone': { ...devices['iPhone 15'], launchOptions: { args: [] } },
} as const;

const shared = {
  testDir: './e2e',
  outputDir: './e2e/.state/results',
  // One workspace shared by every test, so tests run one at a time.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: 'e2e/.state/report', open: 'never' }]],
} satisfies PlaywrightTestConfig;

const local: PlaywrightTestConfig = {
  ...shared,
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  use: {
    baseURL: dashboard,
    launchOptions: { args: [localForms] },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    // The production build, served with the header policy (deploy/security-headers.json), so the
    // tests see the Content Security Policy every host applies.
    command: 'pnpm exec vite build && pnpm exec vite preview --port 5180 --strictPort',
    url: dashboard,
    reuseExistingServer: false,
    timeout: 120_000,
    // The stack's API answers the dashboard on this origin only (its API_ORIGIN).
    env: { VITE_API_ORIGIN: apiOrigin },
  },
  projects: [
    { name: 'sign-in', testMatch: /[\\/]e2e[\\/]auth\.setup\.ts$/ },
    {
      name: 'journeys',
      testMatch: /[\\/]journeys[\\/].*\.e2e\.ts$/,
      dependencies: ['sign-in'],
      use: { ...sizes.desktop, colorScheme: 'light' },
    },
    // Campaign visitors, in every engine.
    ...Object.entries(visitors).map(([name, use]) => ({
      name: name.replace(' ', '-'),
      testMatch: /[\\/]visitors[\\/].*\.e2e\.ts$/,
      dependencies: ['sign-in'],
      use: { ...use, colorScheme: 'light' as const },
    })),
    // Accessibility and layout at every size, in both colour schemes.
    ...(['desktop', 'tablet', 'phone'] as const).flatMap((size) =>
      (['light', 'dark'] as const).map((colorScheme) => ({
        name: `layout-${size}-${colorScheme}`,
        testMatch: /[\\/]e2e[\\/]layout\.e2e\.ts$/,
        dependencies: ['journeys'],
        use: { ...sizes[size], colorScheme },
      })),
    ),
  ],
};

const remote: PlaywrightTestConfig = {
  ...shared,
  globalSetup: './e2e/deployed/global-setup.ts',
  globalTeardown: './e2e/deployed/global-teardown.ts',
  use: {
    ...(process.env['E2E_BASE_URL'] && { baseURL: process.env['E2E_BASE_URL'] }),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'deployed-sign-in', testMatch: /[\\/]deployed[\\/]auth\.setup\.ts$/ },
    {
      name: 'deployed',
      testMatch: /[\\/]deployed[\\/].*\.e2e\.ts$/,
      dependencies: ['deployed-sign-in'],
      use: { ...sizes.desktop, colorScheme: 'light' },
    },
  ],
};

export default defineConfig(deployed ? remote : local);
