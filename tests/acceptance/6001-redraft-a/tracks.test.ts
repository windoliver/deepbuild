import { describe, expect, it } from 'vitest';
import { none } from '../939/helpers.ts';
import { GAP_COURSE, JITTER, RUNS, TAKE_OFF_COURSE, WIDE_COURSE, jumper, type Course } from '../1069/fixtures.ts';
import { courseInput, keep, lockedSide, playtest, runsOf, shown, stage, type Obj, type RunPlay } from '../1069/stage.ts';
import { driveBin, pieceOf, show } from '../556/helpers.ts';
import { baseDrive, basePlay, binaryHash, jumperSourcesDiffer, mergeBase } from './base.ts';

const PLAYTEST = 'packages/checks/playtest';
const REPLICA = 'crates/deep-replica';

interface Level { what: string; course: Course; jitter: number }
const LEVELS: Level[] = [
  { what: 'the gap course', course: GAP_COURSE, jitter: 0 },
  { what: `the gap course at jitter ${JITTER}`, course: GAP_COURSE, jitter: JITTER },
  { what: 'the wide course', course: WIDE_COURSE, jitter: 0 },
  { what: 'the take-off course', course: TAKE_OFF_COURSE, jitter: 0 },
];
interface Played { level: Level; at: string; runs: RunPlay[] }

let played: Promise<Played[]> | undefined;
function jumperRuns(): Promise<Played[]> {
  played ??= (async () => {
    const s = await stage();
    const out: Played[] = [];
    for (const level of LEVELS) {
      const at = keep({ course: level.course });
      const from = s.plays.length;
      const r = await playtest(s, courseInput(at, await lockedSide(level.course), { bots: [jumper(level.jitter, Object.keys(level.course.regions))] }));
      const runs = runsOf(s, at, from, RUNS);
      expect(runs.map((x) => x.i), `${level.what}: the playtest in ${PLAYTEST} plays ${RUNS} runs of the jumper on ${REPLICA}'s replica: ${shown(r)}`).toEqual(Array.from({ length: RUNS }, (_, i) => i));
      out.push({ level, at, runs });
    }
    return out;
  })();
  return played;
}

const entryLines = (reply: Obj): string[] => ((reply['entries'] as Obj[] | undefined) ?? []).map((e) => JSON.stringify(e));
function trackDiffers(what: string, head: Obj, base: Obj): string[] {
  const [a, b] = [entryLines(head), entryLines(base)];
  const k = a.findIndex((line, i) => line !== b[i]);
  if (head['track'] === base['track'] && a.length === b.length && k < 0) return [];
  const at = k < 0 ? Math.min(a.length, b.length) : k;
  return [`${what}: track ${show(head['track'])} of ${a.length} entries, where the merge base's is ${show(base['track'])} of ${b.length}; entry ${at}: ${a[at] ?? 'none'}, where the merge base's holds ${b[at] ?? 'none'}`];
}

describe(`#6001.b7067404 on #1069's fixture levels, which declare no hazards, the jumper plays as the merge base's does, through the playtest extension (packages/checks/playtest) and the replica (crates/deep-replica)`, () => {
  it(`#6001.b7067404 on #1069's gap, wide and take-off courses, 20 runs each and the gap course again at jitter 15, every jumper run's track equals the merge base's jumper's track for the same play call byte for byte`, async () => {
    const levels = await jumperRuns();
    const sha = mergeBase();
    const baseBin = baseDrive();
    if (jumperSourcesDiffer(sha)) expect(binaryHash(baseBin), `the merge base ${sha}'s deep-drive is built from its own sources, so it isn't this checkout's`).not.toBe(binaryHash(driveBin('debug')));
    const differs: string[] = [];
    for (const { level, at, runs } of levels) {
      for (const x of runs) {
        const base = await basePlay(x.run.call, pieceOf(at));
        expect(base['ok'], `${level.what} run ${x.i}: the merge base ${sha}'s replica plays the same call: ${show(base, 600)}`).toBe(true);
        differs.push(...trackDiffers(`${level.what} run ${x.i}`, x.run.reply, base));
      }
    }
    none(differs, `the jumper's tracks equal the merge base ${sha}'s byte for byte`);
  }, 1_080_000); // deadline: the merge base's deep-drive build and 80 plays on it end long before the lane's 20-minute cap

  it(`#6001.b7067404 on #1069's gap, wide and take-off courses, 20 runs each and the gap course again at jitter 15, the jumper plays no copy: every run's play reports copies 0`, async () => {
    const levels = await jumperRuns();
    const copied = levels.flatMap(({ level, runs }) => runs.flatMap((x) => (x.run.reply['copies'] === 0 ? [] : [`${level.what} run ${x.i}: copies ${show(x.run.reply['copies'])}`])));
    none(copied, 'every jumper run on a level with no hazards reports copies 0, the throwaway copies its jumper played');
  }, 900_000); // deadline: the replica's build and 80 runs with their replays end long before the lane's 20-minute cap
});
