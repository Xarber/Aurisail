// SPDX-License-Identifier: AGPL-3.0-only
import { defineConfig } from 'vite';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
function git(...args: string[]) {
  try {
    return execFileSync('git', args, { encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}
const revision = git('rev-parse', 'HEAD') || 'unversioned';
export default defineConfig(({ mode }) => ({
  define: {
    __AS_VERSION__: JSON.stringify(version),
    __AS_REV__: JSON.stringify(revision),
    __AS_DATE__: JSON.stringify(new Date().toISOString()),
    __AS_CHANNEL__: JSON.stringify(process.env.AURISAIL_CHANNEL ?? 'testing'),
    __AS_ASSETS__: '{}',
  },
  server: {
    host: '127.0.0.1',
    fs: {
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/target/**', '**/*.{db,sqlite,key}'],
    },
  },
  build:
    mode === 'desktop'
      ? {
          outDir: 'dist/desktop',
          sourcemap: false,
          target: 'es2022',
          rolldownOptions: { input: { desktop: 'desktop.html', panel: 'panel.html' } },
        }
      : { outDir: 'dist/web', sourcemap: false, target: 'es2022' },
}));
