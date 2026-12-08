import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PLAYTEST_DIR } from '../556/helpers.ts';
import { AC, ACTIONS, PATH, SEED, arenaIface, fighter, staleArena } from './fixtures.ts';
import { TIMEOUT, keep, logicBin, lockPlay, playtest, prebuild, refusedBeforeAnyRun, stage, word, type Obj } from './helpers.ts';

prebuild(() => { logicBin(); });

const HASHES = { graphSha: '0'.repeat(64), shapesSha: '1'.repeat(64) };
const GRID = {
  grid: { cells: 'maze.cells', size: [3, 3], classes: { open: [0], blocked: [1], exit: [2] } },
  units: { cell: 'maze.pos' },
  actions: { step: { control: 'arrow', args: 'option' } },
  legal: { rows: 'maze.rows', count: 'maze.count' },
};
const FIELD = { field: { cells: 'arena.field', size: [16, 16] }, actions: ACTIONS, legal: { rows: PATH.rows, count: PATH.count } };
const input = (play: Obj): Obj => ({ piece: 'piece@1', bots: [fighter()], runs: 2, seed: SEED, span: { steps: 60 }, play });

function recording(): { calls: unknown[]; play: (piece: string, run: Obj) => Promise<Obj> } {
  const calls: unknown[] = [];
  return { calls, play: async (piece, run) => { calls.push({ piece, run }); throw Error('deep.canvas.play: refused: this test hands the check no replica'); } };
}
async function refusedNaming(play: Obj, names: RegExp, what: string): Promise<void> {
  const { runPlaytest } = (await import(join(PLAYTEST_DIR, 'run.ts'))) as Obj;
  const p = recording();
  const r = (await runPlaytest(input(play), p.play)) as Obj;
  const said = ((r['failures'] ?? []) as Obj[]).map((f) => String(f['message'])).join(' | ');
  expect([r['outcome'] === 'passed', r['testsRun'], p.calls.length], `${what} is refused at check before any run, with no replica call: ${said}`).toEqual([false, 0, 0]);
  expect(names.test(said), `${what}'s refusal names ${String(names)}: ${said}`).toBe(true);
}

describe(`${AC[6]} the fighter is refused at check on a form it can't play, a space form without fire, and a sight asset of another world`, () => {
  it(`${AC[6]} a fighter on a grid interface, on a field interface and on a space interface without fire is each refused at check, naming the form or the field`, async () => {
    await refusedNaming(GRID, /grid (form|interface)/, 'the fighter on a grid interface');
    await refusedNaming(FIELD, /field (form|interface)/, 'the fighter on a field interface');
    await refusedNaming(arenaIface(HASHES, { fire: false }), word('fire'), 'the fighter on a space interface without fire');
  });

  it(`${AC[6]} a sight.shapes asset whose source isn't the world's static shapes is refused at check before any run, naming both hashes`, async () => {
    const s = await stage();
    const { at, b } = await keep(staleArena());
    expect(b.shapesSource, 'the sight asset is baked from another world than the level\'s').not.toBe(b.source);
    const from = s.plays.length;
    const r = await playtest(s, { piece: at, bots: [fighter()], runs: 2, seed: SEED, span: { steps: 60 }, play: await lockPlay(arenaIface(b)) });
    const said = refusedBeforeAnyRun(r, s, from, 'a sight asset of another world');
    expect([word(b.shapesSource).test(said), word(b.source).test(said)], `the refusal names the asset's source ${b.shapesSource} and the world's static shapes ${b.source}: ${said}`).toEqual([true, true]);
  }, TIMEOUT);
});
