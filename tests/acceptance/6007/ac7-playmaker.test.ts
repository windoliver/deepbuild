import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild, type JsonObject } from '../190/helpers.ts';
import { lockPlay, planted, playtest, shown, stage, word, type Obj, type Stage } from '../922/helpers.ts';
import { arenaIface } from '../922/fixtures.ts';
import { CLIMB_GATES, craftIface, vehicleIface } from '../5992/fixtures.ts';
import { PLAYTEST_DIR, runSeed, scalar } from '../556/helpers.ts';
import { AC } from './helpers.ts';
import { GOALS, ITEM, PLAY, RUNS, SEED, STEPS, WIN, keep, playmaker, type Variant } from './match.ts';

prebuild(() => { logicBin(); });

const NEVER_PLAYS = 'playmaker-never-plays';
type Band = [number, number];
const EVEN: Band = [0.3, 0.7], ALWAYS: Band = [1, 1];

interface Ended { won: boolean; lost: boolean }
const endOf = (reply: Obj): Ended => {
  const at = (name: string): unknown[] => (reply['values']?.[`${ITEM}.${name}`] as unknown[] | undefined) ?? [];
  const over = at('over').map(scalar).indexOf(1), score = at('score')[over] as number[] | undefined;
  return { won: !!score && score[0]! > score[1]!, lost: !!score && score[0]! < score[1]! };
};
async function twenty(s: Stage, v: Variant, band: Band) {
  const at = keep(v), from = s.plays.length;
  const r = await playtest(s, { piece: at, bots: [playmaker({ share: { [WIN]: band } })], runs: RUNS, seed: SEED, piece_seed: 'run', span: { steps: STEPS }, goals: GOALS, play: await lockPlay(PLAY) });
  const seeds = Array.from({ length: RUNS }, (_, i) => runSeed(SEED, i));
  const runs = seeds.map((seed) => s.plays.slice(from).find((p) => p.piece === at && !!p.call['bot']?.['playmaker'] && p.call['seed'] === seed && p.reply['ok'] === true));
  expect(runs.filter(Boolean).length, `the replica plays the first ${RUNS} matches: ${shown(r)}`).toBe(RUNS);
  const ends = runs.map((p) => endOf(p!.reply));
  return { r, won: ends.filter((e) => e.won).length, lost: ends.filter((e) => e.lost).length };
}

const HASHES = { graphSha: '0'.repeat(64), shapesSha: '1'.repeat(64) };
const rows = { legal: { rows: 'other.rows', count: 'other.count' } };
const step = { step: { control: 'arrow', args: 'option' } };
const OTHER_FORMS: [RegExp, JsonObject][] = [
  [/grid (form|interface)/, { grid: { cells: 'other.cells', size: [3, 3], classes: { open: [0], blocked: [1] } }, units: { cell: 'other.pos' }, actions: step, ...rows }],
  [/space (form|interface)/, arenaIface(HASHES)],
  [/side (form|interface)/, { side: { units: { pos: 'other.pos' }, body: { w: 1, h: 2 }, run: 4, jump: 2, level: '2'.repeat(64) }, actions: step, ...rows }],
  [/vehicle (form|interface)/, vehicleIface(CLIMB_GATES)],
  [/craft (form|interface)/, craftIface('yawing', CLIMB_GATES)],
  [/no board form/, { actions: step, ...rows }],
];

describe(`${AC[7]} the playmaker shows the match can be won and lost`, () => {
  it(`${AC[7]} on side 1 against the match's own side 2, over 20 seeded 3-minute matches, its share of wins lies inside [0.3, 0.7] and it loses at least one`, async () => {
    const { r, won, lost } = await twenty(await stage(), {}, EVEN);
    expect([r.outcome, r.failures.map((f) => f.message)], `the band holds, with ${won} won and ${lost} lost of the first ${RUNS}: ${shown(r)}`).toEqual(['passed', []]);
    expect(lost, `it loses at least one of the first ${RUNS}, of which it wins ${won}`).toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC[7]} against a planted side 2 that stands still it wins all 20`, async () => {
    const { r, won } = await twenty(await stage(), { stands: true }, ALWAYS);
    expect([won, r.outcome, r.failures.map((f) => f.message)], `every match is won: ${shown(r)}`).toEqual([RUNS, 'passed', []]);
  }, TIMEOUT);

  it(`${AC[7]} a planted playmaker that never passes or shoots wins none and fails the band, naming it`, async () => {
    const { r, won } = await twenty(await planted(NEVER_PLAYS), {}, EVEN);
    expect(won, 'it wins none').toBe(0);
    const band = r.failures.find((f) => f.test === 'bot 0' && f.message.startsWith('playtest.band'));
    expect(band && word(WIN).test(band.message) && band.message.includes(`[${EVEN.join(', ')}]`), `playtest.band names the band win [0.3, 0.7]: ${shown(r)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[7]} a playmaker on any other form is refused before any run, naming the form`, async () => {
    const { runPlaytest } = (await import(join(PLAYTEST_DIR, 'run.ts'))) as Obj;
    for (const [form, play] of OTHER_FORMS) {
      const calls: unknown[] = [];
      const r = (await runPlaytest({ piece: 'piece@1', bots: [playmaker()], runs: 2, seed: SEED, span: { steps: 60 }, play }, async (piece: string) => { calls.push(piece); throw Error('refused: this test hands the check no replica'); })) as Obj;
      const said = ((r['failures'] ?? []) as Obj[]).map((f) => String(f['message'])).join(' | ');
      expect([r['outcome'] === 'passed', r['testsRun'], calls.length], `refused before any run and any replica call: ${said}`).toEqual([false, 0, 0]);
      expect([form.test(said), word('playmaker').test(said)], `the refusal names the playmaker and ${String(form)}: ${said}`).toEqual([true, true]);
    }
  });
});
