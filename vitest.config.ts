// SPDX-License-Identifier: AGPL-3.0-only
import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'json-summary', 'lcov'],
      include: ['packages/**/*.ts', 'apps/**/*.ts'],
      exclude: ['**/*.d.ts'],
    },
  },
});
