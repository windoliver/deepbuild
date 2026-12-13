import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PLAYTEST_DIR } from '../556/helpers.ts';
import { AC, CORRIDOR, PAD, SEED, spaceIface, walker, type Graphed } from './fixtures.ts';
import { word, type Obj } from './helpers.ts';

const SPACE = spaceIface({ level: CORRIDOR, graph: Buffer.alloc(0), graphSha: '0'.repeat(64), linkKinds: [] } as Graphed);
const GRID = {
  grid: { cells: 'maze.cells', size: [3, 3], classes: { open: [0], blocked: [1], exit: [2] } },
  units: { cell: 'maze.pos' },
  actions: { step: { control: 'arrow', args: 'option' } },
  legal: { rows: 'maze.rows', count: 'maze.count' },
};
const BOTS: Record<string, Obj> = {
  legal: { legal: { pick: 'seeded' } },
  explorer: { explorer: {} },
  descender: { descender: { action: 'jump' } },
  model: { model: { provider: 'local@1', every: 15, budget: { calls: 1, tokens: 100 } } },
};
const forward = { policy: { keys: { [PAD]: [[0.05, { stick: 'left', x: 0, y: 64 }]] } } };
const input = (play: Obj, bots: Obj[], more: Obj = {}): Obj => ({ piece: 'piece@1', bots, runs: 2, seed: SEED, span: { steps: 60 }, play, ...more });
const NAMES_SPACE = /space (form|interface)/;

interface Played { calls: unknown[]; play: (piece: string, run: Obj) => Promise<Obj> }
function recording(): Played {
  const calls: unknown[] = [];
  return { calls, play: async (piece, run) => { calls.push({ piece, run }); throw Error('deep.canvas.play: refused: this test hands the check no replica'); } };
}
const load = async (file: string): Promise<Obj> => (await import(join(PLAYTEST_DIR, file))) as Obj;
function refusedNaming(r: Obj, calls: unknown[], names: RegExp[], what: string): void {
  const said = ((r['failures'] ?? []) as Obj[]).map((f) => String(f['message'])).join(' | ');
  expect([r['outcome'] === 'passed', r['testsRun'], calls.length], `${what} is refused at check before any run, with no replica call: ${said}`).toEqual([false, 0, 0]);
  expect(names.some((n) => n.test(said)), `${what}'s refusal names ${names.map(String).join(' or ')}: ${said}`).toBe(true);
}

describe(`${AC[8]} grid checks and bots are refused on a space interface, the walker on a grid one, and a space interface on a game project`, () => {
  it(`${AC[8]} a playtest naming the legal bot, the explorer, the descender or a model bot on a space interface is refused at check, naming the form or the bot`, async () => {
    const { runPlaytest } = await load('run.ts');
    for (const [kind, bot] of Object.entries(BOTS)) {
      const p = recording();
      refusedNaming(await runPlaytest(input(SPACE, [bot]), p.play), p.calls, [NAMES_SPACE, word(kind)], `the ${kind} bot on a space interface`);
    }
  });

  it(`${AC[8]} rules.legal and grid.reach over a playtest on a space interface are each refused at check, naming the form or the check`, async () => {
    const [{ runLegal }, { runReach }] = [await load('legal.ts'), await load('reach.ts')];
    const legal = recording();
    refusedNaming(await runLegal({ playtest: 'space', seed: SEED }, input(SPACE, [forward]), legal.play), legal.calls, [NAMES_SPACE, /rules\.legal/], 'rules.legal on a space interface');
    const reach = recording();
    refusedNaming(await runReach({ playtest: 'space' }, input(SPACE, [forward]), reach.play), reach.calls, [NAMES_SPACE, /grid\.reach/], 'grid.reach on a space interface');
  });

  it(`${AC[8]} a walker on a grid interface and a space interface on a game project are each refused at check, naming the form or the bot`, async () => {
    const { runPlaytest } = await load('run.ts');
    const grid = recording();
    refusedNaming(await runPlaytest(input(GRID, [walker(['exit'])]), grid.play), grid.calls, [/grid (form|interface)/, word('walker')], 'the walker on a grid interface');
    const game = recording();
    refusedNaming(await runPlaytest(input(SPACE, [forward], { build: 'game' }), game.play), game.calls, [NAMES_SPACE], 'a space interface on a game project');
  });
});
