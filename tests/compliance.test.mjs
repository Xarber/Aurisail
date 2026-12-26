// SPDX-License-Identifier: AGPL-3.0-only
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { check } from '../scripts/validate-uads.mjs';
const load = (p) => JSON.parse(readFileSync(p, 'utf8'));
test('real manifest validates', () => assert.doesNotThrow(() => check()));
for (const [name, mutate] of Object.entries({
  visibility: (d) => (d.distribution.visibility = 'private'),
  publication: (d) => d.distribution.publicChannels.push('unapproved'),
  duplicate: (d) => d.requirements.push({ ...d.requirements[0], status: 'failed' }),
  unknown: (d) => (d.requirements[0].id = 'UADS-GIT-999'),
  platform: (d) => d.project.platforms.pop(),
  profile: (d) => (d.project.profiles = ['other']),
  missing: (d) => d.requirements.pop(),
  classification: (d) => (d.requirements[0].applicability = 'optional'),
  unsupported: (d) => (d.requirements[0].status = 'passed'),
  evidence: (d) => d.requirements[0].evidence.push('doc/missing.md'),
  traversal: (d) => d.requirements[0].evidence.push('../outside'),
  malformed: (d) => (d.exceptions = [{}]),
  expired: (d) => {
    const r = d.requirements[0];
    r.status = 'waived';
    r.applicability = 'approved-exception';
    d.exceptions = [
      {
        id: r.id,
        project: 'Aurisail',
        platforms: ['web'],
        reason: 'test',
        risks: 'test',
        mitigations: 'test',
        approval: 'fictional',
        approvedOn: '2000-01-01',
        reviewBy: '2001-01-01',
        reconsider: 'test',
      },
    ];
  },
  cycle: (_, r) => (r[0].dependencies = [r[0].id]),
  registry: (_, r) => r.push(r[0]),
}))
  test(`rejects ${name}`, () => {
    const d = load('uads.json'),
      r = load('config/uads-requirements.json').requirements;
    mutate(d, r);
    assert.throws(() => check(d, r));
  });
