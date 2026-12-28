import { describe, expect, it } from 'vitest';
import { GAP_COURSE, JITTER, RUNS, SEED, SPAN, STUCK, TAKE_OFF_COURSE, goalsOf, jumper, sideIface, type Course } from '../1069/fixtures.ts';
import { coursePiece } from '../1069/helpers.ts';
import { PLANTS } from './fixtures.ts';
import {
  TIMEOUT, baseDrive, baseStage, canon, copiesOf, driveBin, keepPiece, lockPlay, logicBin, playtestSpec, prebuild, runCheck, runsOf, shown, stage,
  type Obj, type Result, type RunPlay, type Stage,
} from './stage.ts';

prebuild(() => { logicBin(); driveBin('debug'); baseDrive(); });

interface Case { name: string; course: Course; jitter: number; each: boolean; stuck: boolean }
const CASES: Case[] = [
  { name: 'the gap course at jitter 0', course: GAP_COURSE, jitter: 0, each: true, stuck: true },
  { name: 'the gap course at jitter 15', course: GAP_COURSE, jitter: JITTER, each: false, stuck: false },
  { name: 'the take-off course at jitter 0', course: TAKE_OFF_COURSE, jitter: 0, each: true, stuck: true },
];
const atOf = (c: Course): string => keepPiece(c === GAP_COURSE ? 'the gap course' : 'the take-off course', () => coursePiece({ course: c }));
async function inputOf(c: Case, runs = RUNS): Promise<Obj> {
  const regions = Object.keys(c.course.regions);
  return {
    piece: atOf(c.course), bots: [jumper(c.jitter, regions)], runs, seed: SEED, span: { steps: SPAN },
    ...(c.stuck ? { stuck: STUCK } : {}), goals: goalsOf(regions, c.each), play: await lockPlay(sideIface(c.course) as Obj),
  };
}
async function played(s: Stage, input: Obj, runs = RUNS): Promise<{ r: Result; runs: RunPlay[] }> {
  const from = s.pool.log.length;
  const r = await runCheck(s.hub, playtestSpec(input));
  return { r, runs: runsOf(s, String(input['piece']), from, runs, SEED) };
}
const entriesOf = (reply: Obj): string => canon(reply['entries'] ?? null);

describe('#6001.b7067404 levels with no hazards play exactly as at the merge base', () => {
  it('#6001.b7067404 on #1069\'s fixture levels, which declare no hazards, the jumper\'s tracks equal the merge base\'s byte for byte and it plays no copy', async () => {
    const head = await stage();
    const base = await baseStage();
    for (const c of CASES) {
      const input = await inputOf(c);
      const now = await played(head, input);
      const then = await played(base, input);
      expect([now.runs.length, then.runs.length], `${c.name}: both replicas played ${RUNS} runs of the jumper: ${shown(now.r)} || ${shown(then.r)}`).toEqual([RUNS, RUNS]);
      for (const [k, x] of now.runs.entries()) {
        const y = then.runs[k]!;
        expect(Array.isArray(x.run['entries']) && (x.run['entries'] as unknown[]).length > 0, `${c.name} run ${x.i}: the jumper wrote entries, so the tracks compared are not empty`).toBe(true);
        expect([x.seed, x.run['track'], entriesOf(x.run)], `${c.name} run ${x.i}: its track by hash and its entries equal the merge base's`).toEqual([y.seed, y.run['track'], entriesOf(y.run)]);
        expect(copiesOf(x.run), `${c.name} run ${x.i}: the jumper plays no copy (copies: [])`).toEqual([]);
      }
    }
  }, TIMEOUT);

  it('#6001.b7067404 planted jumper-copies-unhazarded: a jumper that plays copies before a link with no hazard near plays copies on #1069\'s gap course', async () => {
    const p = await stage(PLANTS.unhazarded);
    const { r, runs } = await played(p, await inputOf(CASES[0]!, 2), 2);
    expect(runs.length, `the planted jumper played 2 runs: ${shown(r)}`).toBe(2);
    expect(runs.some((x) => (copiesOf(x.run) ?? []).some((c) => c.copies > 0)), `a planted run plays copies: ${canon(runs.map((x) => copiesOf(x.run) ?? null))}`).toBe(true);
  }, TIMEOUT);
});
