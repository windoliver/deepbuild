import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { repoRoot } from './helpers.mjs';

const section12a = () => {
  const text = readFileSync(join(repoRoot, 'docs', 'parallel-proof.md'), 'utf8');
  const start = text.indexOf('### 12a.');
  assert.ok(start >= 0, 'docs/parallel-proof.md has no section 12a');
  const end = text.indexOf('\n### ', start + 1);
  return text.slice(start, end < 0 ? undefined : end);
};

test('#5281.2e8ef678 parallel proof 12a names the dogfood stop-hold readings for Stop holds and the release budgets lane record for Release gates', () => {
  const bullet = section12a().split('\n- ').find((part) => part.includes('Stop holds') && part.includes('Release gates'));
  assert.ok(bullet, 'section 12a has no passage naming both the Stop holds and the Release gates lines');
  assert.match(bullet, /Stop holds reads[^.]*dogfood week's stop-hold readings/);
  assert.ok(bullet.includes('benchmarks/dogfood/stop-holds.json'), 'Stop holds names no record benchmarks/dogfood/stop-holds.json');
  assert.match(bullet, /Release gates reads the release budgets lane's record/);
  assert.ok(bullet.includes('release-budgets.mjs'), 'Release gates names no release-budgets.mjs');
  assert.ok(bullet.includes('~/.deepbuild/lanes/release-budgets-<candidate>.json'), 'Release gates names no lane record');
  assert.ok(bullet.includes('benchmarks/releases/<candidate>.json'), 'Release gates names no committed copy under benchmarks/releases');
});
