import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { binary, brief, buildBinaries, evidenceStore, FIXTURES, fixtureDoc, issuesOf, REPO, startHelper, tempDir, world } from './helper.mjs';

const PATHS = ['items/p/params/box', 'items/p/at/pos', 'items/v/params/outline'];
const PLANTS = [['check_refuses_indexed_driver_targets', 'drivers/d/target', 'the driver'], ['read_refuses_every_name', 'items/v/params/src', 'the vector']];

function git(args, options = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  return spawnSync('git', args, { cwd: REPO, env, maxBuffer: 2 ** 31 - 1, ...options });
}

function mergeBaseHelper() {
  const found = git(['merge-base', 'HEAD', 'origin/main'], { encoding: 'utf8' });
  if (found.status !== 0) throw Error(`BLOCKED: no merge base of HEAD and origin/main: ${found.stderr}`);
  const base = found.stdout.trim();
  if (git(['diff', '--quiet', base, '--', '.', ':(exclude)tests']).status === 0) return { base, bin: binary('deep-show') };
  const dir = tempDir('base');
  const tar = git(['archive', '--format=tar', base]);
  if (tar.status !== 0) throw Error(`BLOCKED: git archive ${base} failed: ${String(tar.stderr)}`);
  const unpacked = spawnSync('tar', ['-x', '-C', dir], { input: tar.stdout, maxBuffer: 2 ** 31 - 1 });
  if (unpacked.status !== 0) throw Error(`BLOCKED: unpacking ${base} failed: ${String(unpacked.stderr)}`);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_') && k !== 'CARGO_TARGET_DIR'));
  const [bin] = buildBinaries(['deep-show'], dir, env);
  return { base, bin };
}

async function heldReadings(bin, extra = {}) {
  const store = evidenceStore(tempDir('ac8'));
  store.put('vector.svg');
  store.put('look.json');
  const helper = await startHelper(world(store.evidence, extra), bin);
  try {
    if (helper.world.ok !== true) return { pid: helper.pid, refused: `the helper refused the world ${brief(extra)}: ${brief(helper.world)}` };
    const imported = await helper.tableImport(join(FIXTURES, 'table.csv'));
    if (imported.ok !== true || !imported.reply?.asset) return { pid: helper.pid, refused: `the table import failed: ${brief(imported)}` };
    const shown = await helper.show(fixtureDoc('ac8-held'));
    const values = await helper.values(PATHS, ['0s', '1s']);
    const frames = await helper.frames(2, '1s');
    return {
      pid: helper.pid,
      issues: issuesOf(shown).map((i) => `${i.code} at ${i.path}`).sort(),
      values: Object.fromEntries(PATHS.map((p) => [p, values.reply?.values?.[p] ?? null])),
      frames: (frames.reply?.frames ?? []).map((f) => f.pixel_hash ?? null),
    };
  } finally {
    helper.close();
  }
}

function differences(base, here) {
  if (here.refused) return [here.refused];
  const out = [];
  for (const i of here.issues.filter((i) => !base.issues.includes(i))) out.push(`${i} here, not on the merge base`);
  for (const i of base.issues.filter((i) => !here.issues.includes(i))) out.push(`${i} on the merge base, not here`);
  for (const p of PATHS) if (JSON.stringify(here.values[p]) !== JSON.stringify(base.values[p])) out.push(`${p} at 0s and 1s is ${brief(here.values[p], 160)} here, ${brief(base.values[p], 160)} on the merge base`);
  if (JSON.stringify(here.frames) !== JSON.stringify(base.frames)) out.push(`the frames at 0s and 1s hash ${here.frames.join(', ') || 'to nothing'} here, ${base.frames.join(', ') || 'to nothing'} on the merge base`);
  return out;
}

test('#2061 AC8 a driver on index 3 of the list, a channel on at/pos/0, and a vector, a look and a table naming held files evaluate and draw as on the merge base; a check refusing every indexed driver target fails this naming the driver, and a read refusing every name fails it naming the vector', { timeout: 55 * 60_000 }, async () => {
  buildBinaries(['deep-show']);
  const { base, bin } = mergeBaseHelper();
  const before = await heldReadings(bin);
  assert.ok(!before.refused && before.frames.length === 2 && before.frames.every(Boolean), `the merge base ${base.slice(0, 9)} (helper ${before.pid}) does not draw the held document: ${brief(before, 800)}`);
  const here = await heldReadings(binary('deep-show'));
  const now = differences(before, here);
  assert.deepEqual(now, [], `helper ${here.pid} against the merge base's ${before.pid}:\n  ${now.join('\n  ')}`);
  const missed = [];
  for (const [planted, path, what] of PLANTS) {
    const run = await heldReadings(binary('deep-show'), { planted });
    const found = differences(before, run);
    if (!found.some((f) => f.includes(path))) missed.push(`the planted ${planted} (helper ${run.pid}) does not fail this test naming ${what} (${path}): ${found.length ? found.join('; ') : 'it reads as the merge base does'}`);
  }
  assert.deepEqual(missed, [], missed.join('\n'));
});
