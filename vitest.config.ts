import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'shared',
          root: './packages/shared',
          environment: 'node',
          include: ['src/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'calculation',
          root: './packages/calculation',
          environment: 'node',
          include: ['src/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'data',
          root: './packages/data',
          environment: 'node',
          include: ['src/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'mcp',
          root: './apps/mcp',
          environment: 'node',
          include: ['src/**/*.test.ts'],
        },
      },
      {
        // Schema, constraint and RLS tests run against an in-process Postgres
        // (PGlite) with a minimal Supabase shim, so they need no Docker.
        test: {
          name: 'database',
          root: './supabase',
          environment: 'node',
          include: ['tests/**/*.test.ts'],
          testTimeout: 60_000,
          hookTimeout: 120_000,
        },
      },
      {
        extends: './apps/web/vite.config.ts',
        test: {
          name: 'web',
          root: './apps/web',
          environment: 'jsdom',
          globals: true,
          setupFiles: ['./vitest.setup.ts'],
          include: ['src/**/*.test.{ts,tsx}'],
          // Booting jsdom and rendering a route costs more than the 5s default
          // allows once several projects run at once, and a test that fails for
          // want of time says nothing about the code. Nothing is waived: every
          // assertion still has to pass, and a genuinely hung test still fails.
          testTimeout: 20_000,
          // Placeholder credentials so modules that assert on configuration can
          // load. The Supabase client itself is mocked in tests.
          env: {
            VITE_SUPABASE_URL: 'http://localhost:54321',
            VITE_SUPABASE_ANON_KEY: 'test-anon-key',
            VITE_MARKET_DATA_PROVIDER: 'mock',
          },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['packages/*/src/**', 'apps/web/src/**', 'apps/mcp/src/**'],
      exclude: ['**/__tests__/**', '**/*.test.*'],
    },
  },
});
