import { describe, expect, it } from 'vitest';
import { graphBytes, runTool } from '../271/helpers.ts';
import { RUNS, SEED, regionGoals, walker } from '../273/fixtures.ts';
import { TIMEOUT, firstIn, logicBin, none, planted, playtest, positions, prebuild, runsOf, shown, stage, stuckNamed, word, type Stage } from '../273/helpers.ts';
import { AC } from './helpers.ts';
import { STUCK, WALKER_PLANT, keepPiece, lockedPit, pitPiece } from './piece.ts';
import { CELL, CRATE, EDGE_A, END_A, END_B, FAR_REGION, PIT_DEPTH, centre, nearDocked, nodeUnder, pitParams, pitWorld, readNav, rideLinks, type Nav } from './pit.ts';

prebuild(() => { logicBin(); });
const SPAN = 1200;

let graph: Promise<Nav> | undefined;
const baked = (): Promise<Nav> => (graph ??= graphBytes(pitParams(), pitWorld()).then(readNav));
const rideOf = (g: Nav, from: [number, number, number]): number => g.links.findIndex((l) => l.kind === 'ride' && l.a === nodeUnder(g, from));

async function pitRuns(s: Stage, runs: number) {
  const g = await baked();
  const at = keepPiece(pitPiece(g, [{ link: rideOf(g, END_A), nearOpen: true }, { link: rideOf(g, END_B), nearOpen: false }]));
  const from = s.plays.length;
  const r = await playtest(s, { piece: at, bots: [walker(['far'])], runs, seed: SEED, span: { steps: SPAN }, stuck: STUCK, goals: regionGoals(['far']), play: await lockedPit(g) });
  return { r, runs: runsOf(s, at, from, runs), start: centre(g, nodeUnder(g, END_A)) };
}
const boardsAt = (pos: number[][]): number => pos.findIndex((p) => p[0]! > EDGE_A);

describe(`${AC[5]} ride links across a pit: the navigate job writes them and the walker waits, rides and reaches the goal`, () => {
  it(`${AC[5]} the navigate job writes two ride links naming the platform, from the node under each end to the node under the other`, async () => {
    const g = await baked();
    const [a, b] = [nodeUnder(g, END_A), nodeUnder(g, END_B)];
    expect(g.version === 3 || g.version === 4, `ride links are written in nav.graph@3 or the next version, not @${g.version}`).toBe(true);
    expect(rideLinks(g).map((l) => [l.a, l.b, l.shape]).sort(), 'two one-way ride links, each naming the platform, ride 0').toEqual([[a, b, 0], [b, a, 0]].sort());
  }, TIMEOUT);

  it(`${AC[5]} a ride naming a static or a dynamic body is refused at bake, naming the body`, async () => {
    const said = await Promise.all(['floor_a', CRATE].map(async (body) => [body, (await runTool(pitParams(body), pitWorld())).refused] as const));
    none(said.filter(([body, refused]) => !refused || !word(body).test(refused)).map(([body, refused]) => `a ride naming ${body} is not refused naming it: ${refused}`), 'rides naming a body that is not a kinematic body with a follow channel');
  }, TIMEOUT);

  it(`${AC[5]} the walker waits on the start node while the ride link is closed, rides and reaches the goal past the pit in 20 of 20 seeded runs`, async () => {
    const s = await stage();
    const { r, runs, start } = await pitRuns(s, RUNS);
    expect([r.outcome, r.testsRun, r.failures.map((f) => f.message)], `the playtest passes 20 runs: ${shown(r)}`).toEqual(['passed', RUNS, []]);
    expect(runs.length, 'the replica played 20 runs of the walker').toBe(RUNS);
    none(runs.flatMap((x) => {
      const pos = positions(x.run.reply);
      const board = boardsAt(pos);
      const waited = pos.some((p, k) => k < board && !nearDocked(k) && Math.hypot(p[0]! - start[0], p[2]! - start[2]) <= 2 * CELL);
      return [
        ...(board > 0 && nearDocked(board) ? [] : [`run ${x.i} first leaves the near floor at step ${board}, while the ride link is closed`]),
        ...(waited ? [] : [`run ${x.i} never stands on the start node while the ride link is closed`]),
        ...(Math.min(...pos.map((p) => p[1]!)) > -1 ? [] : [`run ${x.i} falls into the pit`]),
        ...(firstIn(pos, FAR_REGION) >= 0 ? [] : [`run ${x.i} never reaches the goal past the pit`]),
      ];
    }), 'every run waits at the closed link, rides and reaches the goal');
  }, TIMEOUT);

  it(`${AC[5]} a planted walker that steps on while the link is closed (${WALKER_PLANT}) falls into the pit and ends stuck, naming the step`, async () => {
    const p = await planted(WALKER_PLANT);
    const { r, runs } = await pitRuns(p, 2);
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    expect(runs.map((x) => {
      const pos = positions(x.run.reply);
      return [nearDocked(boardsAt(pos)), Math.min(...pos.map((v) => v[1])) <= -PIT_DEPTH + 0.5];
    }), 'each run steps off the near floor while the link is closed and falls into the pit').toEqual([[false, true], [false, true]]);
    none(runs.flatMap((x) => stuckNamed(r, x.i, positions(x.run.reply), STUCK.by, STUCK.within.steps)), 'each run fails playtest.stuck naming the step its unit last moved');
  }, TIMEOUT);
});
