import { describe, expect, it } from 'vitest';
import { LIMIT_MS, changedSinceMergeBase, runSuite, shown } from './helpers.ts';

describe('#1893.f724b383 #316\'s suite passes unchanged', () => {
  it('#1893.f724b383 tests/acceptance/316/ is as the merge base has it, and its suite run as its README runs it exits 0 with no failed test', async () => {
    const changed = changedSinceMergeBase('tests/acceptance/316/');
    expect(changed, `#316's suite must be unchanged against the merge base with origin/main; changed: ${changed.join(', ')}`).toEqual([]);
    const r = await runSuite('tests/acceptance/316', ['--no-file-parallelism']);
    console.log(r.stdout.slice(-4000));
    expect(r.code, `vitest run --root tests/acceptance/316 --no-file-parallelism must pass: ${shown(r)}\n${r.stdout.slice(-6000)}`).toBe(0);
  }, LIMIT_MS);
});
