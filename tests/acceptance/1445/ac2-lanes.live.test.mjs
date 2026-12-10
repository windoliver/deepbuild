import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { CHECKOUT, ID, cleanEnv } from './helpers.mjs';

const DOC_LANES = ['design links and names', 'catalogue drift', 'public text'];
const DOC_LINTS = ['scripts/doc-ceilings.mjs', 'scripts/glossary-lint.mjs'];

async function docLaneCommands() {
  const { checks } = await import(pathToFileURL(join(CHECKOUT, 'scripts/lanes.mjs')).href);
  const lanes = DOC_LANES.map((name) => [name, checks.find((lane) => lane.name === name)?.commands]);
  const lint = checks.find((lane) => lane.name === 'lint')?.commands ?? [];
  const lints = DOC_LINTS.map((script) => [`lint: ${script}`, lint.filter(([, first]) => first === script)]);
  const absent = [...lanes, ...lints].filter(([, commands]) => !commands?.length).map(([name]) => name);
  assert.deepEqual(absent, [], 'scripts/lanes.mjs runs none of these doc lanes');
  return [...lanes, ...lints].flatMap(([name, commands]) => commands.map((command) => [name, command]));
}

test(`${ID.matched} the doc lanes pass on the checkout, with the open issues read through gh`, { timeout: 900_000 }, async (t) => {
  const auth = spawnSync('gh', ['auth', 'status'], { env: cleanEnv(), encoding: 'utf8' });
  if (auth.status !== 0) {
    t.skip(`INCONCLUSIVE: gh isn't signed in or can't reach GitHub, so the design links lane can't read the open issues: ${`${auth.error?.message ?? ''}${auth.stderr ?? ''}`.trim()}`);
    return;
  }
  const failed = [];
  for (const [name, [command, ...args]] of await docLaneCommands()) {
    const r = spawnSync(command, args, { cwd: CHECKOUT, env: cleanEnv(), encoding: 'utf8', timeout: 600_000, maxBuffer: 1 << 28 });
    const output = `${r.stdout ?? ''}${r.stderr ?? ''}`.replaceAll(CHECKOUT, '<checkout>').trim().split('\n').slice(-12).join('\n  ');
    t.diagnostic(`${name}: ${[command, ...args].join(' ').replace(process.execPath, 'node')} exited ${r.status ?? r.signal}`);
    if (r.status !== 0) failed.push(`${name} exited ${r.status ?? r.signal}:\n  ${output}`);
  }
  assert.deepEqual(failed, [], `the doc lanes don't pass:\n${failed.join('\n')}`);
});
