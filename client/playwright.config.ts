import { defineConfig } from '@playwright/test';
const apiPort = process.env.E2E_API_PORT ?? '3000';
const webPort = process.env.E2E_WEB_PORT ?? '5173';
const apiUrl = `http://127.0.0.1:${apiPort}`;
const webUrl = `http://127.0.0.1:${webPort}`;
export default defineConfig({
  testDir: './tests/e2e',
  // One disposable database per run; each test owns its API process and fresh seed.
  workers: 1,
  use: { baseURL: webUrl },
  webServer: [
    { command: `npm run dev -- --port ${webPort}`, url: webUrl, reuseExistingServer: false, env: { API_PROXY_TARGET: apiUrl } },
  ],
});
