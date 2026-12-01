import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the "@/*" alias straight from tsconfig.json (native Vite support).
  resolve: {
    tsconfigPaths: true,
  },
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['config/vitest.setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['**/node_modules/**', '**/e2e/**', '.next/**', 'coverage/**'],
    env: {
      // Skip T3 Env runtime validation in unit tests; tests that need a
      // variable set it explicitly.
      SKIP_ENV_VALIDATION: 'true',
    },
  },
});
