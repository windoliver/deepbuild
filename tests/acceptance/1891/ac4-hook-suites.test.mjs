import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { CHECKOUT, run } from './helpers.mjs';

const ID = '#1891.6f3b1f79';
const SUITES = [
  'hook-replies', 'hook-parent', 'verdict-chat', 'verdict-stop', 'onboarding',
  'codex-hub', 'codex-files', 'codex-loop-verdict',
  'pi-takeover',
  'callers',
  'start-version', 'version-reading', 'footprint-doctor', 'late-fast-lane',
].map((name) => `packages/hub/test/${name}.test.ts`);

test(`${ID} AC4: the hub's hook suites for each agent, and those over the touched files, pass as the merge base has them`, { timeout: 1_800_000 }, async (t) => {
  const missing = SUITES.filter((suite) => !existsSync(join(CHECKOUT, suite)));
  assert.deepEqual(missing, [], 'a hub suite this criterion runs is gone from the checkout');
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('NODE_TEST')) delete env[key];
  const r = await run(process.execPath, [join(CHECKOUT, 'node_modules/vitest/vitest.mjs'), 'run', ...SUITES], { env });
  const summary = r.lines.filter((line) => /^\s*(Test Files|Tests)\s/.test(line) || /^\s*FAIL\s/.test(line)).join('\n');
  t.diagnostic(summary);
  assert.equal(r.status, 0, `the hub suites fail:\n${summary}\n${r.lines.slice(-60).join('\n')}`.replaceAll(CHECKOUT, '<checkout>/'));
  assert.doesNotMatch(summary, /\bfailed\b/, `vitest reports a failure:\n${summary}`);
});
