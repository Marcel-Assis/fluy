import { defineConfig } from 'vitest/config';

// Exige FLUY_TEST_DATABASE_URL apontando para um Postgres local. Ver supabase/README.md.
export default defineConfig({ test: { include: ['supabase/tests/**/*.test.ts'], testTimeout: 20_000, hookTimeout: 60_000 } });
