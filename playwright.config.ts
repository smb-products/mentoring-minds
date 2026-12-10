import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests for the wiring tickets (docs/WIRING.md). They drive a real production
 * build signed in as real users, against their own database (E2E_DATABASE_URL, name
 * must contain "test"). Each spec file starts from a fresh copy of the demo data.
 *
 *   npm run build:e2e     once, and after changing code (sign-in on)
 *   npm run test:e2e      everything that's switched on
 *   npm run test:e2e -- w4                one ticket
 *   npm run test:e2e -- --headed w6       watch it
 *
 * Areas still on the mock are skipped, with the reason. tests/e2e/README.md has more.
 */
if (existsSync('.env')) process.loadEnvFile('.env');

const PORT = Number(process.env.E2E_PORT ?? 3200);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;
const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? 'postgresql://postgres@localhost:5432/mm_e2e_test';
process.env.E2E_DATABASE_URL = E2E_DATABASE_URL;
const chrome = process.env.E2E_CHROME_PATH; // optional: use an installed Chrome instead of Playwright's

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  // One database, one server: specs run one at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL,
    // Less motion: the opening (src/components/kids/Opening.tsx) doesn't play and nothing moves under a click.
    // tests/e2e/kids-look.spec.ts turns motion back on to test it.
    contextOptions: { reducedMotion: 'reduce' },
    timezoneId: 'America/New_York',
    locale: 'en-US',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Full Chromium (new headless), not the headless shell: the shell has no PDF viewer and
    // downloads PDFs, so a worksheet opened in a new tab never gets a URL (w4).
    ...(chrome ? { launchOptions: { executablePath: chrome } } : { channel: 'chromium' }),
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    // Parents mostly use phones: specs tagged @phone run here too.
    { name: 'phone', grep: /@phone/, use: { ...devices['Pixel 7'] } },
    // The checker's browser tests for merged tickets (tests/holdout/*.spec.ts).
    // Specs only: tests/holdout/*.test.ts are vitest files, and loading them breaks the whole run (0 tests listed).
    { name: 'holdout', testDir: 'tests/holdout', testMatch: '**/*.spec.ts', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `npx next start -p ${PORT}`,
        url: `${baseURL}/sign-in`,
        // Lanes set E2E_REUSE_SERVER=0: a server already on the port may be another build.
        reuseExistingServer: !process.env.CI && process.env.E2E_REUSE_SERVER !== '0',
        timeout: 60_000,
        env: {
          DATABASE_URL: E2E_DATABASE_URL,
          DIRECT_URL: E2E_DATABASE_URL,
          ALLOW_LOCAL_UPLOADS: 'true',
          BLOB_READ_WRITE_TOKEN: '',
          AUTH_TRUST_HOST: 'true',
        },
      },
});
