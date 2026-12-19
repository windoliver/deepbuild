import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { placeHubBinaries, selectBinaries } from '../../../scripts/proof-binaries.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const FILE = 'tests/acceptance/3178/suites.test.ts';
const HUB = ['deep-hook', 'deep-show'];

function rowFiles() {
  const source = readFileSync(join(REPO, FILE), 'utf8');
  const rows = [...source.matchAll(/\{ suite: '([^']+)', file: '([^']+)'/g)].map(([, suite, file]) => ({ suite, file }));
  const walk = (dir) => readdirSync(dir).flatMap((name) => {
    const at = join(dir, name);
    if (['node_modules', 'twins', 'fixtures'].includes(name)) return [];
    return statSync(at).isDirectory() ? walk(at) : /\.test\.ts$/.test(name) ? [relative(REPO, at)] : [];
  });
  const files = new Set(rows.map(({ file }) => file));
  for (const suite of new Set(rows.map((row) => row.suite))) {
    for (const file of walk(join(REPO, 'tests/acceptance', suite))) if (relative(`tests/acceptance/${suite}`, file).split('/').slice(0, -1).some((s) => /redraft/.test(s))) files.add(file);
    for (const name of readdirSync(join(REPO, 'tests/acceptance')).filter((n) => n.startsWith(`${suite}-`) && /redraft/.test(n))) for (const file of walk(join(REPO, 'tests/acceptance', name))) files.add(file);
  }
  return { rows, files: [...files] };
}

test('#3293.5e7eda0a the before lane runs tests/acceptance/3178/suites.test.ts with deep-hook and deep-show built into its copy\'s target/debug/', () => {
  const selected = selectBinaries(REPO, [FILE]);
  assert.ok(selected.hub.includes(FILE), `#3293.5e7eda0a the lane runs ${FILE} in its group with no hub binaries: selectBinaries gave ${JSON.stringify(selected)}`);
  for (const name of HUB) assert.ok(selected.target.includes(name), `#3293.5e7eda0a the lane builds no ${name} for ${FILE}: selectBinaries gave target ${JSON.stringify(selected.target)}`);

  const scratch = mkdtempSync(join(tmpdir(), 'dh3293b-'));
  try {
    const copy = join(scratch, 'copy'), bin = join(scratch, 'bin');
    mkdirSync(join(copy, 'target', 'debug'), { recursive: true });
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(copy, 'target', 'debug', 'deep-hook.d'), 'left by the bay build\n');
    for (const name of selected.target) writeFileSync(join(bin, name), `built ${name}\n`);
    placeHubBinaries(copy, bin, selected.hub.includes(FILE) ? selected.target : []);
    for (const name of HUB) {
      const placed = join(copy, 'target', 'debug', name);
      assert.ok(existsSync(placed), `#3293.5e7eda0a after the lane places binaries for ${FILE}, the copy's target/debug/ holds no ${name}, so its rows' setupHome ends BLOCKED and the row INCONCLUSIVE`);
      assert.equal(readFileSync(placed, 'utf8'), `built ${name}\n`, `#3293.5e7eda0a the copy's target/debug/${name} is not this side's build`);
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('#3293.5e7eda0a every binary a file run by a row of tests/acceptance/3178/suites.test.ts needs from target/ is given to that file', () => {
  const { rows, files } = rowFiles();
  assert.equal(rows.length, 7, `#3293.5e7eda0a ${FILE} no longer holds the seven rows of #3178's table: ${JSON.stringify(rows)}`);
  const outer = selectBinaries(REPO, [FILE]).target;
  const needing = files.map((file) => ({ file, target: selectBinaries(REPO, [file]).target })).filter(({ target }) => target.includes('deep-hook'));
  assert.ok(needing.length > 0, `#3293.5e7eda0a no file a row runs needs deep-hook, so this test would prove nothing: ${JSON.stringify(files)}`);
  const missing = needing.flatMap(({ file, target }) => target.filter((name) => !outer.includes(name)).map((name) => `${file} needs ${name}`));
  assert.deepEqual(missing, [], `#3293.5e7eda0a the lane gives ${FILE} target ${JSON.stringify(outer)}, short of what the files its rows run need`);
});
