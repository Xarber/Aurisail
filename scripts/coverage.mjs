// SPDX-License-Identifier: AGPL-3.0-only
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import assert from 'node:assert/strict';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const base = process.env.COVERAGE_BASE || git('rev-list', '--max-parents=0', 'HEAD').trim();
assert(/^[a-f0-9]{40}$/.test(base));
const report = JSON.parse(readFileSync('coverage/coverage-final.json', 'utf8'));
const budgets = JSON.parse(readFileSync('config/performance-budgets.json', 'utf8')).coverage;
let lines = 0,
  hit = 0,
  branches = 0,
  taken = 0;
for (const [path, f] of Object.entries(report)) {
  const file = relative('.', path);
  const changed = new Set();
  const diff = git('diff', '-U0', base, '--', file);
  const untracked = !git('ls-files', '--', file).trim();
  for (const [, start, n] of diff.matchAll(/^@@ .*?\+(\d+)(?:,(\d+))? @@/gm)) {
    for (let i = 0; i < Number(n ?? 1); i++) changed.add(Number(start) + i);
  }
  const touch = (n) => untracked || changed.has(n);
  const covered = new Map();
  for (const [id, loc] of Object.entries(f.statementMap)) {
    const l = loc.start.line;
    if (touch(l)) covered.set(l, Math.max(covered.get(l) ?? 0, f.s[id]));
  }
  lines += covered.size;
  hit += [...covered.values()].filter(Boolean).length;
  for (const [id, b] of Object.entries(f.branchMap)) {
    if (![b.loc, ...b.locations].some((loc) => touch(loc.start.line))) continue;
    branches += f.b[id].length;
    taken += f.b[id].filter(Boolean).length;
  }
}
console.log({ base, lines, hit, branches, taken });
if (lines) assert((hit / lines) * 100 >= budgets.changedLines, 'changed lines');
if (branches) assert((taken / branches) * 100 >= budgets.changedBranches, 'changed branches');
