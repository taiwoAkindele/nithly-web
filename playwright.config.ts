import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end browser tests against an isolated stack: the api-e2e, mongo-e2e and mailpit-e2e
 * services of nithly-server's compose file (profile e2e), started and seeded by global setup with
 * synthetic data only. The dashboard runs on its own Vite port with its proxy pointed there.
 */
const dashboard = 'http://localhost:5180';

const sizes = {
  desktop: { viewport: { width: 1280, height: 800 } },
  tablet: { viewport: { width: 820, height: 1180 }, hasTouch: true },
  phone: { ...devices['Pixel 7'] },
} as const;

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/.state/results',
  // One seeded workspace shared by every test, so tests run one at a time.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: 'e2e/.state/report', open: 'never' }]],
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  use: {
    baseURL: dashboard,
    launchOptions: {
      // The test plays the business's website itself, on an address Chromium treats as public, and
      // the form host is localhost; Chromium blocks a public page from framing a local one. Real
      // sites and the real form host are both public, so this is a test-only setting.
      args: ['--disable-features=LocalNetworkAccessChecks'],
    },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'pnpm exec vite --port 5180 --strictPort --bypass-lock',
    url: dashboard,
    reuseExistingServer: false,
    timeout: 120_000,
    // The proxy sends the target's host name; the API serves the dashboard only on localhost.
    env: { API_PROXY_TARGET: 'http://localhost:3100' },
  },
  projects: [
    { name: 'sign-in', testMatch: /auth\.setup\.ts/ },
    {
      name: 'journeys',
      testMatch: /journeys\/.*\.e2e\.ts/,
      dependencies: ['sign-in'],
      use: { ...sizes.desktop, colorScheme: 'light' },
    },
    // Accessibility and layout at every size, in both colour schemes.
    ...(['desktop', 'tablet', 'phone'] as const).flatMap((size) =>
      (['light', 'dark'] as const).map((colorScheme) => ({
        name: `layout-${size}-${colorScheme}`,
        testMatch: /layout\.e2e\.ts/,
        dependencies: ['journeys'],
        use: { ...sizes[size], colorScheme },
      })),
    ),
  ],
});
