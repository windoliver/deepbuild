import { describe, expect, it } from 'vitest';
import { AC, CORRIDOR, FULL, PAD, PUBLISHED, SEED, YAW } from './fixtures.ts';
import { TIMEOUT, keep, locked, logicBin, playtest, prebuild, refusedBeforeAnyRun, shown, stage, word } from './helpers.ts';

prebuild(() => { logicBin(); });

const forward = { policy: { keys: { [PAD]: [[0.05, { stick: 'left', x: 0, y: FULL }]] } } };
const inputOf = (at: string, play: object) => ({ piece: at, bots: [forward], runs: 2, seed: SEED, span: { steps: 60 }, always: PUBLISHED, play });

describe(`${AC[1]} a space interface's names are held to their declared types before any run`, () => {
  it(`${AC[1]} a space interface whose pos names an f64 array fails play.missing before any run, naming the name, and one declaring both grid and space fails play.missing naming both forms`, async () => {
    const s = await stage();
    const { at, g } = await keep(CORRIDOR);
    const from = s.plays.length;
    const f64 = await playtest(s, inputOf(at, await locked(g, { pos: YAW })));
    const said = refusedBeforeAnyRun(f64, s, from, 'the space interface whose pos names the f64 array hero.yaw');
    expect([said.includes('play.missing'), word(YAW).test(said)], `it fails play.missing naming ${YAW}: ${said}`).toEqual([true, true]);
    const from2 = s.plays.length;
    const both = await playtest(s, inputOf(at, await locked(g, { grid: true })));
    const said2 = refusedBeforeAnyRun(both, s, from2, 'the interface that declares both grid and space');
    expect([said2.includes('play.missing'), word('grid').test(said2), word('space').test(said2)], `it fails play.missing naming both forms: ${said2}`).toEqual([true, true, true]);
  }, TIMEOUT);

  it(`${AC[1]} the same space interface with every name of its declared type passes that gate and its runs are played`, async () => {
    const s = await stage();
    const { at, g } = await keep(CORRIDOR);
    const r = await playtest(s, inputOf(at, await locked(g)));
    expect([r.testsRun, r.failures.filter((f) => f.message.startsWith('play.missing')).map((f) => f.message)], `the interface passes the gate and both runs are played: ${shown(r)}`).toEqual([2, []]);
  }, TIMEOUT);
});
