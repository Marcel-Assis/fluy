import { defineConfig, devices } from '@playwright/test';

// Os fluxos rodam no navegador contra a demonstração: banco descartável e dados fictícios. Ver supabase/README.md.
const port = 8799;
export default defineConfig({
  testDir: 'e2e',
  // Um banco só para todos os testes.
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    ...devices['Desktop Chrome'], baseURL: `http://localhost:${port}`, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo',
    ...(process.env.CHROMIUM_PATH && { launchOptions: { executablePath: process.env.CHROMIUM_PATH } }),
  },
  webServer: { command: 'node scripts/demo-local.ts', port, env: { PORT: String(port) }, reuseExistingServer: false, gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 } },
});
