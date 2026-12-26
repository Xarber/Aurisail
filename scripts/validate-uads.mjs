// SPDX-License-Identifier: AGPL-3.0-only
import { strict as assert } from 'node:assert';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { parse } from 'yaml';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const read = (p) => readFileSync(resolve(root, p), 'utf8');
const json = (p) => JSON.parse(read(p));
const exists = (p) => {
  const real = realpathSync(resolve(root, p));
  assert(
    real.startsWith(root + sep) &&
      !p.includes('..') &&
      statSync(real).isFile() &&
      statSync(real).size > 0,
    `unsafe or empty evidence ${p}`,
  );
};
const ajv = new Ajv2020({ strict: true, allErrors: true });
ajv.addFormat(
  'date',
  (v) =>
    /^\d{4}-\d\d-\d\d$/.test(v) &&
    Number.isFinite(Date.parse(v)) &&
    new Date(v).toISOString().slice(0, 10) === v,
);
const validate = ajv.compile(json('config/uads-schema.json'));
const unique = (arr, tag) => {
  const index = new Map(arr.map((r) => [r.id, r]));
  assert.equal(index.size, arr.length, `duplicate ${tag}`);
  return index;
};
export function check(
  data = json('uads.json'),
  registry = json('config/uads-requirements.json').requirements,
) {
  assert(validate(data), ajv.errorsText(validate.errors));
  const declared = unique(data.requirements, 'declaration'),
    rules = unique(registry, 'rule'),
    exceptions = unique(data.exceptions, 'exception');
  assert.equal(declared.size, rules.size, 'incomplete requirement set');
  const project = data.project;
  for (const p of ['desktop-app', 'web-app', 'web-service', 'library', 'cli-tool'])
    assert(project.profiles.includes(p), p);
  for (const p of [
    'macos-arm64',
    'macos-x64',
    'windows-x64',
    'windows-arm64',
    'linux-x64',
    'linux-arm64',
    'web',
  ])
    assert(project.platforms.includes(p), p);
  assert.equal(data.distribution.visibility, 'public', 'preserve authorized repository visibility');
  assert.equal(data.distribution.publicChannels.length, 0);
  const scripts = json('package.json').scripts;
  const covered = new Set();
  const walk = (id, path = []) => {
    assert(!path.includes(id), `circular dependencies ${id}`);
    const r = rules.get(id);
    assert(r, `unknown ID ${id}`);
    for (const parent of r.dependencies) walk(parent, [...path, id]);
  };
  for (const [id, r] of rules) {
    const decl = declared.get(id);
    assert(decl, `missing ${id}`);
    walk(id);
    for (const key of [
      'title',
      'description',
      'condition',
      'priority',
      'verification',
      'gate',
      'exceptionPolicy',
    ])
      assert(typeof r[key] === 'string' && r[key].trim(), `${id} ${key}`);
    assert(r.sections.length && r.evidence.length && r.checks.length, id);
    r.sections.forEach((n) => {
      assert(Number.isInteger(n) && n >= 0 && n <= 52);
      covered.add(n);
    });
    for (const c of r.checks) assert(scripts[c], c);
    for (const p of [...r.evidence, ...decl.evidence]) exists(p);
    assert(
      r.evidence.every((p) => decl.evidence.includes(p)),
      `${id} evidence`,
    );
    if (
      ['conditional', 'not-applicable'].includes(decl.applicability) ||
      ['blocked', 'failed'].includes(decl.status)
    )
      assert(decl.reason?.trim(), `${id} rationale`);
    if (decl.applicability === 'not-applicable')
      assert(r.condition === 'Native mobile targets', `${id} cannot exclude`);
    assert.equal(decl.applicability === 'not-applicable', decl.status === 'not-applicable');
    assert.equal(decl.applicability === 'approved-exception', exceptions.has(id));
    assert.equal(decl.status === 'waived', exceptions.has(id));
    if (r.condition === 'All applicable builds' && !exceptions.has(id))
      assert.equal(decl.applicability, 'required', id);
    if (decl.status === 'passed')
      assert(
        decl.evidence.some((p) => p.startsWith('doc/reports/')),
        `${id} needs evidence report`,
      );
  }
  for (let n = 0; n <= 52; n++) assert(covered.has(n), `missing UADS section ${n}`);
  const today = new Date().toISOString().slice(0, 10);
  for (const [id, e] of exceptions) {
    assert(declared.has(id) && !id.startsWith('UADS-SEC-'), id);
    assert(
      e.approvedOn <= today && e.reviewBy > today && e.approvedOn < e.reviewBy,
      `${id} waiver dates`,
    );
    assert(
      e.platforms.every((p) => project.platforms.includes(p)),
      id,
    );
  }
  const q = data.quality;
  assert.equal(q.registry, 'config/uads-requirements.json');
  assert.equal(q.budgets, 'config/performance-budgets.json');
  assert.equal(q.release, 'config/release-metadata.json');
  for (const k of q.commands) assert(scripts[k], k);
  const budgets = json(q.budgets);
  assert(budgets.coverage.changedLines >= 80 && budgets.coverage.changedBranches >= 70);
  assert(
    budgets.web.initialGzipJsBytes > 0 &&
      budgets.native.callbackP99Fraction < 1 &&
      budgets.server.loopbackP95Ms > 0,
  );
  const release = json(q.release);
  assert.equal(release.channels.testing, 'development');
  assert.deepEqual(release.publicDestinations, []);
  const workflow = parse(read('.github/workflows/uads-quality.yml'));
  assert.deepEqual(workflow.on.pull_request.branches, ['testing', 'beta', 'main']);
  assert('workflow_dispatch' in workflow.on && !workflow.on.push);
  for (const job of Object.values(workflow.jobs)) {
    for (const step of job.steps) {
      for (const [, name] of (step.run ?? '').matchAll(/npm run ([\w:-]+)/g))
        assert(scripts[name], name);
      if (step.uses) assert(/@[a-f0-9]{40}$/.test(step.uses), step.uses);
    }
  }
  const states = {};
  for (const { status } of declared.values()) states[status] = (states[status] ?? 0) + 1;
  return states;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  console.log('Structure passed. Functional states:', check());
