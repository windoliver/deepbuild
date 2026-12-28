import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ID, MIN, PLANT, QUIET_CHECK, REPO, replicaBin, THEMES, WINDOWS } from './helpers.ts';

interface Checked { theme: string; window: string; status: number | null; out: string }

async function quietRuns(plant?: string): Promise<Checked[]> {
  expect(existsSync(QUIET_CHECK), `#1464's quiet check exists at scripts/quiet-check.mjs (README, Pinned 4)`).toBe(true);
  const drive = await replicaBin(plant !== undefined);
  const { DEEP_HUB_PLANT: _unplanted, ...rest } = process.env;
  const env = { ...rest, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', ...(plant ? { DEEP_HUB_PLANT: plant } : {}) };
  const runs: Checked[] = [];
  for (const theme of THEMES) {
    for (const window of WINDOWS) {
      const r = spawnSync(process.execPath, [QUIET_CHECK, '--drive', drive, '--theme', theme, '--window', window], { cwd: REPO, env, encoding: 'utf8', timeout: 10 * MIN, maxBuffer: 64 * 1024 * 1024 });
      runs.push({ theme, window, status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? ` ${r.error.message}` : ''}` });
    }
  }
  return runs;
}

let clean: Promise<Checked[]> | undefined;
const cleanRuns = (): Promise<Checked[]> => (clean ??= quietRuns());

describe(`AC3 ${ID.quiet} #1464's quiet check passes in light and dark at 800x600 and 1512x982`, () => {
  it('AC3 the quiet check exits 0 in light and dark at both 800x600 and 1512x982', async () => {
    const failed = (await cleanRuns()).filter((r) => r.status !== 0).map((r) => `${r.theme} ${r.window} exits ${r.status}:\n${r.out.slice(-2000)}`);
    expect(failed, failed.join('\n\n')).toEqual([]);
  }, 60 * MIN);

  it(`AC3 wrong program: a stage that reads calm with the hub down (${PLANT.calmWhileDown}) fails the quiet check in each theme and window, naming the window`, async () => {
    const before = (await cleanRuns()).filter((r) => r.status !== 0);
    expect(before.map((r) => `${r.theme} ${r.window}`), 'the clean quiet check already fails, so the plant can\'t be told from it').toEqual([]);
    const missed = (await quietRuns(PLANT.calmWhileDown)).filter((r) => r.status === 0 || !r.out.includes(r.window)).map((r) => `${r.theme} ${r.window} exits ${r.status}:\n${r.out.slice(-1000)}`);
    expect(missed, `the planted ${PLANT.calmWhileDown} stage passed the quiet check, or its failure didn't name the window:\n${missed.join('\n\n')}`).toEqual([]);
  }, 60 * MIN);
});
