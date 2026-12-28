import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const AC3 = 'AC3 #4820.dc346058';
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const GOLDEN = /(?:^|\/)goldens?\/|\.golden\.[^/]+$/;

function git(...args) {
  const r = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26 });
  assert.equal(r.status, 0, `${AC3}: git ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout.trim();
}

const goldensChangedSince = (from, to = []) => git('diff', '--name-only', from, ...to).split('\n').filter((path) => GOLDEN.test(path));

test(`${AC3} every golden is unchanged between the merge base with origin/main and this tree`, () => {
  const base = git('merge-base', 'HEAD', 'origin/main');
  const changed = goldensChangedSince(base);
  assert.deepEqual(changed, [], `${AC3}: the change edits goldens against the merge base ${base.slice(0, 9)}: ${changed.join(', ')}`);
});

test(`${AC3} the golden diff names the goldens of a commit that re-recorded the castle's`, () => {
  const recorded = git('log', '-1', '--format=%H', 'HEAD', '--', 'tests/goldens/422');
  assert.notEqual(recorded, '', `${AC3}: the history holds a commit that wrote tests/goldens/422`);
  const changed = goldensChangedSince(`${recorded}^`, [recorded]);
  assert.ok(changed.some((path) => path.startsWith('tests/goldens/422/')), `${AC3}: the diff of ${recorded.slice(0, 9)} names the castle goldens it wrote: ${changed.join(', ')}`);
});
