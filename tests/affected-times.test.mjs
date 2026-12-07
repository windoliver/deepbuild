import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { dump, LONG, sandbox, start, tree } from './acceptance/2574/helpers.mjs';

const SLOW = 'tests/fixture-times/slow.test.ts';
const BROKEN = 'tests/fixture-times-broken.test.mjs';
const HOOK_MS = 1200;

test('a run notes each file it ran in ~/.deepbuild/test-times.jsonl: its time with its hooks, and whether it failed anew', LONG, async (t) => {
  const box = sandbox(t);
  const fixture = tree(box, {
    [SLOW]: `import { beforeAll, expect, test } from 'vitest';\nbeforeAll(() => new Promise((done) => setTimeout(done, ${HOOK_MS})));\ntest('passes after a slow hook', () => { expect(1).toBe(1); });\n`,
    [BROKEN]: `import assert from 'node:assert/strict';\nimport test from 'node:test';\ntest('breaks', () => { assert.equal(1, 2); });\n`,
  });
  const run = await start(box, fixture, [SLOW, BROKEN]).done;
  const all = dump(run);
  const ledger = join(box.home, '.deepbuild', 'test-times.jsonl');
  assert.ok(existsSync(ledger), `no ${ledger} after the run\n${all}`);
  const rows = readFileSync(ledger, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const slow = rows.find((row) => row.file === SLOW), broken = rows.find((row) => row.file === BROKEN);
  assert.equal(slow?.state, 'PASS', `${JSON.stringify(rows)}\n${all}`);
  assert.ok(slow.ms >= HOOK_MS, `${SLOW} noted ${slow.ms} ms, under its ${HOOK_MS} ms hook\n${all}`);
  assert.equal(broken?.state, 'FAIL', `${JSON.stringify(rows)}\n${all}`);
  for (const row of [slow, broken]) {
    assert.match(row.tree, /^[0-9a-f]{40}$/);
    assert.equal(row.branch, 'main');
    assert.ok(Date.parse(row.at) > 0);
  }
});
