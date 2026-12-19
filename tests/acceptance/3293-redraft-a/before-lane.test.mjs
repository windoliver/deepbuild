import { strict as assert } from 'node:assert';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { placeHubBinaries, selectBinaries } from '../../../scripts/proof-binaries.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const META = 'tests/acceptance/3178/suites.test.ts';

test('#3293.5e7eda0a the before lane selects deep-hook and deep-show for tests/acceptance/3178/suites.test.ts', () => {
  assert.ok(existsSync(join(REPO, META)), `${META} must exist in the checkout under test`);
  const selected = selectBinaries(REPO, [META]);
  assert.ok(selected.target.includes('deep-hook'), `selectBinaries gave ${META} target ${JSON.stringify(selected.target)}, without deep-hook: its child Vitest rows end BLOCKED and the lane reports them INCONCLUSIVE`);
  assert.ok(selected.target.includes('deep-show'), `selectBinaries gave ${META} target ${JSON.stringify(selected.target)}, without deep-show`);
  assert.ok(selected.hub.includes(META), `selectBinaries' hub ${JSON.stringify(selected.hub)} leaves out ${META}, so the lane runs it in the group with no hub binary in target/debug/`);
});

test('#3293.5e7eda0a the bay that runs tests/acceptance/3178/suites.test.ts holds a built deep-hook in target/debug/', () => {
  const bay = mkdtempSync(join(tmpdir(), 'dh3293a-bay-'));
  const bin = mkdtempSync(join(tmpdir(), 'dh3293a-bin-'));
  try {
    mkdirSync(join(bay, 'target', 'debug'), { recursive: true });
    writeFileSync(join(bay, 'target', 'debug', 'deep-hook.d'), 'deep-hook: src/main.rs\n');
    const selected = selectBinaries(REPO, [META]);
    for (const name of selected.target) writeFileSync(join(bin, name), `built ${name}\n`, { mode: 0o755 });
    placeHubBinaries(bay, bin, selected.hub.includes(META) ? selected.target : []);
    assert.ok(existsSync(join(bay, 'target', 'debug', 'deep-hook')), `after the lane placed ${META}'s binaries the bay's target/debug/ has no deep-hook (target ${JSON.stringify(selected.target)}, hub ${JSON.stringify(selected.hub)}): setupHome throws BLOCKED and the rows come back INCONCLUSIVE`);
    assert.ok(existsSync(join(bay, 'target', 'debug', 'deep-show')), `after the lane placed ${META}'s binaries the bay's target/debug/ has no deep-show`);
  } finally {
    rmSync(bay, { recursive: true, force: true });
    rmSync(bin, { recursive: true, force: true });
  }
});
