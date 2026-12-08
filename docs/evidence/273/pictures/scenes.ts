import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { pieceOf } from '../../tests/acceptance/556/helpers.ts';
import { centre, readNav } from '../../tests/acceptance/271/graph.ts';
import { BAND, BOUNDS_ROAM, BOUNDS_TWELVE, HOLED, JUMP_INDEX, KILL_Y, OPEN, PIT_LEVEL, POS, PUBLISHED, RATE, ROOM, SEED, STUCK, TWELVE, regionGoals, roamer, walker, type Level } from '../../tests/acceptance/273/fixtures.ts';
import { DRIVE_PLANTS, TIMEOUT, botEntries, findingsOf, freshReplica, isPressOf, keep, locked, logicBin, planted, playtest, positions, prebuild, runSeed, runsOf, stage, stepOfEntry, type Stage } from '../../tests/acceptance/273/helpers.ts';

prebuild(() => { logicBin(); });

type V3 = [number, number, number];
const r3 = (p: readonly number[]): V3 => [Number(p[0]!.toFixed(3)), Number(p[1]!.toFixed(3)), Number(p[2]!.toFixed(3))];
const out: Record<string, unknown> = {};
const save = () => writeFileSync(new URL('./scenes.json', import.meta.url), JSON.stringify(out));
const levelOut = (l: Level, graph: Buffer) => {
  const nav = readNav(graph);
  return { solids: l.solids, regions: l.regions, start: l.start, nodes: nav.nodes.map((_, i) => r3(centre(nav, i))), sha: nav.sha };
};
const outcome = (r: { outcome: string; testsRun: number; failures: { message: string }[] }) => ({ outcome: r.outcome, testsRun: r.testsRun, failures: r.failures.map((f) => f.message) });

async function walked(s: Stage, level: Level, to: string[], steps: number, runs: number, more = {}, piece = {}) {
  const { at, g } = await keep(level, piece);
  const from = s.plays.length;
  const r = await playtest(s, { piece: at, bots: [{ ...walker(to, more) }], runs, seed: SEED, span: { steps }, stuck: STUCK, goals: regionGoals(to), play: await locked(g) });
  const played = runsOf(s, at, from, runs);
  return { level: levelOut(level, g.graph), result: outcome(r), runs: played.map((x) => ({ seed: x.seed, pos: positions(x.run.reply).map(r3), jumps: botEntries(x.run.reply).filter(isPressOf(JUMP_INDEX)).map(stepOfEntry) })) };
}

it('walker and roamer scenes', async () => {
  const s = await stage();
  out['twelve'] = await walked(s, TWELVE, ['first', 'second', 'third'], 60 * RATE, 3);
  save();
  out['pit'] = await walked(s, PIT_LEVEL, ['far'], 15 * RATE, 3, { skill: { jitter: 0 } });
  const p = await planted(DRIVE_PLANTS.pressesOnce);
  out['pitOnce'] = await walked(p, PIT_LEVEL, ['far'], 15 * RATE, 1, { skill: { jitter: 0 } });
  const j = await walked(s, PIT_LEVEL, ['far'], 15 * RATE, 20, { skill: { jitter: 8 }, share: { far: [...BAND] } });
  out['pitJitter'] = { result: j.result, crossed: j.runs.map((x) => x.pos.some((q) => q[0] >= 11 && q[0] <= 13 && q[1] >= -0.5 && q[1] <= 1.5)), jumps: j.runs.map((x) => x.jumps) };
  save();
  const { at, g } = await keep(HOLED);
  const r = await playtest(s, { piece: at, bots: [roamer({ kill_y: KILL_Y, bounds: BOUNDS_TWELVE })], runs: 3, seed: SEED, span: { steps: 2000 }, always: PUBLISHED, play: await locked(g) });
  const fresh = await freshReplica();
  const falls = [];
  for (const f of findingsOf(r).filter((x) => x.kind === 'fell')) {
    const i = Number(f.run.split(' ').at(-1));
    const replay = await fresh.play({ piece: pieceOf(at), seed: f.seed ?? runSeed(SEED, i), span: { steps: f.step! + 1 }, track: f.track, values: [POS], frames: [] }, at);
    falls.push({ run: f.run, step: f.step, entries: f.track.length, pos: positions(replay).map(r3) });
  }
  out['holed'] = { level: levelOut(HOLED, g.graph), result: outcome(r), killY: KILL_Y, falls };
  save();
  for (const level of [ROOM, OPEN]) {
    const k = await keep(level);
    const rr = await playtest(s, { piece: k.at, bots: [roamer({ kill_y: -5, bounds: BOUNDS_ROAM, report: ['unreached'] })], runs: 2, seed: SEED, span: { steps: 6000 }, always: PUBLISHED, play: await locked(k.g) });
    out[level.name] = { level: levelOut(level, k.g.graph), result: outcome(rr), unreached: findingsOf(rr).filter((f) => f.kind === 'unreached').map((f) => ({ run: f.run, nodes: f.nodes })) };
    save();
  }
}, TIMEOUT);
