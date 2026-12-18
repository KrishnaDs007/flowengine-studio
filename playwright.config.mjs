import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './apps/web/e2e',
  testMatch: '**/*.e2e.ts',
  use: {
    baseURL: 'http://127.0.0.1:4300',
    browserName: 'chromium',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command:
        'pnpm --filter @flowengine/web run start --hostname 127.0.0.1 --port 4300',
      url: 'http://127.0.0.1:4300',
    },
    {
      command: 'pnpm --filter @flowengine/api run start',
      env: { API_PORT: '4400' },
      url: 'http://127.0.0.1:4400/health',
    },
  ],
});
