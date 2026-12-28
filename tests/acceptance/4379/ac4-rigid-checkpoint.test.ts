import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TIMEOUT } from '../2012/helpers.ts';
import {
  COST_REPEAT, CRITERIA, DROP, REPO, RIGID_STEPS, builtProbe, git, judged, measured, mergeBase, parsedLine, rigidPile, tail, verdictFailures, writtenWorld,
} from './helpers.ts';

const ID = CRITERIA[4];
const KEPT_SUITES = ['tests/acceptance/2009', 'tests/acceptance/1918', 'tests/acceptance/1919', 'tests/acceptance/1921'];
const CHECKPOINT_FILES: [string, string][] = [
  ['2009', 'ac4-interface.test.ts'],
  ['1918', 'ac1-channel-targets.test.ts'],
  ['1921', 'ac5-seek-columns.test.ts'],
];

function sizeOf(probe: string, world: string): { bytes: number; restoredSame: boolean; continuesSame: boolean } {
  const r = spawnSync(probe, ['cost', world, String(RIGID_STEPS), '3'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30 });
  expect(r.status, `the probe checkpoints the pile: ${r.stderr.slice(-2000)}`).toBe(0);
  const o = parsedLine(r.stdout, 'the probe\'s checkpoint of the pile');
  return { bytes: o['bytes'] as number, restoredSame: o['restored_same'] === true, continuesSame: o['continues_same'] === true };
}

describe(`${ID} a rigid world's checkpoint is 5x smaller and 5x faster than full-world bincode 1 + base64/JSON`, () => {
  it(`${ID} a 200-box pile's checkpoint is at least 5x smaller and its roundtrip at least 5x faster than the merge base's, restoring the same state`, async () => {
    const world = writtenWorld(rigidPile(), 'pile');
    const change = builtProbe('change');
    const base = builtProbe('base');
    const now = sizeOf(change, world);
    const then = sizeOf(base, world);
    console.log(`the pile's checkpoint after ${RIGID_STEPS} steps: ${now.bytes} bytes here, ${then.bytes} bytes at the merge base`);
    const ratio = measured(['ratio', change, base, world, String(RIGID_STEPS), String(COST_REPEAT)]);
    console.log(`roundtrips: ${JSON.stringify(ratio.extra)}`);
    expect(now.restoredSame && now.continuesSame, 'a restored checkpoint holds the pile bit for bit and steps on as the straight run').toBe(true);
    expect(now.bytes * DROP, `the checkpoint (${now.bytes} bytes) is at most a fifth of the merge base's ${then.bytes}`).toBeLessThanOrEqual(then.bytes);
    const verdict = await judged('the pile\'s checkpoint roundtrip p50 over the merge base\'s', ratio, 1 / DROP);
    const { failed, inconclusive } = verdictFailures([verdict]);
    expect(failed, 'the roundtrip is at least 5x faster').toEqual([]);
    expect(inconclusive.length ? `INCONCLUSIVE: ${inconclusive.join('; ')}` : '', 'the roundtrip is judged on the reference Mac at rest').toBe('');
  }, TIMEOUT * 3);

  it(`${ID} the #2009, #1918, #1919, #1921 and #4039 suites are unchanged from the merge base and their checkpoint files pass`, () => {
    const at = mergeBase();
    const kept = [...KEPT_SUITES, ...git(['ls-tree', '-d', '--name-only', at, 'tests/acceptance/']).toString().split('\n').filter((d) => /^tests\/acceptance\/4039(\b|-)/.test(d))];
    const changed = git(['diff', '--name-only', at, '--', ...kept]).toString().split('\n').filter(Boolean);
    expect(changed, `files changed since the merge base ${at.slice(0, 12)} under ${kept.join(', ')}`).toEqual([]);
    const vitest = join(REPO, 'node_modules', '.bin', 'vitest');
    expect(existsSync(vitest), 'vitest is installed (npm ci)').toBe(true);
    const failed = CHECKPOINT_FILES.flatMap(([suite, file]) => {
      const r = spawnSync(vitest, ['run', '--root', `tests/acceptance/${suite}`, file, '--testTimeout=3600000', '--no-file-parallelism'], {
        cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT, killSignal: 'SIGKILL', env: { ...process.env, NO_COLOR: '1' },
      });
      return r.status === 0 ? [] : [`tests/acceptance/${suite}/${file} exited ${r.status ?? r.signal}: ${tail(r.stdout)}`];
    });
    expect(failed, 'the kept suites\' checkpoint files pass').toEqual([]);
  }, TIMEOUT * 4);
});
