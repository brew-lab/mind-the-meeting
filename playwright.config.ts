import { availableParallelism } from 'node:os';
import { defineConfig } from '@playwright/test';

/**
 * Every test starts its own Chromium with its own profile, and some wait in real time for a heartbeat, so they run side
 * by side. `pretend` proves the stand-ins for Meet and Home Assistant by themselves; when they are broken, the rest
 * would mean nothing and does not run. `unattended` waits longest, so it starts first.
 */
export default defineConfig({
  testDir: 'test/e2e',
  fullyParallel: true,
  workers: Math.max(4, Math.floor(availableParallelism() / 3)),
  timeout: 60_000,
  expect: { timeout: 8_000 },
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  // Holds a browser profile for each test, so only keep them where something went wrong.
  preserveOutput: 'failures-only',
  projects: [
    { name: 'pretend', testMatch: 'pretend-*.spec.ts' },
    { name: 'unattended', testMatch: 'unattended.spec.ts', dependencies: ['pretend'] },
    {
      name: 'extension',
      testIgnore: ['pretend-*.spec.ts', 'unattended.spec.ts'],
      dependencies: ['pretend'],
    },
  ],
});
