import { describe, expect, it } from 'vitest';
import { HASH, TIMEOUT, none, show, type Obj } from '../184/helpers.ts';
import { pieceOf } from '../556/helpers.ts';
import { GAP_COURSE, JITTER, RUNS, TAKE_OFF_COURSE, WIDE_COURSE, goalsOf, jumper, type Course } from '../1069/fixtures.ts';
import { botEntries, courseInput, keep, lockedSide, playtest, runsOf, shown, stage } from '../1069/stage.ts';
import { baseDrive, playedAtBase } from './base.ts';

const PLAYTEST_PACKAGE = 'packages/checks/playtest';

interface Level { name: string; course: Course; more: Obj; moves: boolean }
const LEVELS: Level[] = [
  { name: 'the gap course at jitter 0', course: GAP_COURSE, more: {}, moves: true },
  { name: `the gap course at jitter ${JITTER}`, course: GAP_COURSE, more: { bots: [jumper(JITTER, Object.keys(GAP_COURSE.regions))], goals: goalsOf(['gap'], false), stuck: undefined }, moves: true },
  { name: 'the take-off course', course: TAKE_OFF_COURSE, more: {}, moves: false },
  { name: 'the wide course', course: WIDE_COURSE, more: {}, moves: false },
];

interface Run { level: Level; i: number; seed: number; at: string; call: Obj; reply: Obj }

async function changeRuns(): Promise<Run[]> {
  const s = await stage();
  const out: Run[] = [];
  for (const level of LEVELS) {
    const at = keep({ course: level.course });
    const from = s.plays.length;
    const r = await playtest(s, courseInput(at, await lockedSide(level.course), level.more));
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.map((x) => x.i), `the playtest of ${PLAYTEST_PACKAGE} at the change plays 20 runs of the jumper on ${level.name}, each in a replica: ${shown(r)}`).toEqual(Array.from({ length: RUNS }, (_, i) => i));
    out.push(...runs.map((x) => ({ level, i: x.i, seed: x.seed, at, call: x.run.call, reply: x.run.reply })));
  }
  return out;
}
let ran: Promise<Run[]> | undefined;
const runsAtChange = (): Promise<Run[]> => (ran ??= changeRuns());

const entriesOf = (reply: Obj): Obj[] => (Array.isArray(reply['entries']) ? (reply['entries'] as Obj[]) : []);
function trackDiffering(r: Run, base: Obj | undefined, rev: string): string[] {
  const what = `${r.level.name} run ${r.i} (seed ${r.seed})`;
  if (!base || base['ok'] !== true) return [`${what}: the merge base's replica doesn't play it: ${show(base, 400)}`];
  if (typeof r.reply['track'] !== 'string' || !HASH.test(r.reply['track'])) return [`${what}: its play at the change names no track hash: ${show(r.reply['track'])}`];
  const [mine, theirs] = [entriesOf(r.reply), entriesOf(base)];
  if (r.reply['track'] === base['track'] && JSON.stringify(mine) === JSON.stringify(theirs)) return [];
  const k = Array.from({ length: Math.max(mine.length, theirs.length) }, (_, j) => j).find((j) => JSON.stringify(mine[j]) !== JSON.stringify(theirs[j])) ?? 0;
  return [`${what}: its track ${String(r.reply['track'])} (${mine.length} entries) differs from the merge base's ${String(base['track'])} (${theirs.length} entries), first at entry ${k}: ${show(mine[k], 300)} at the change, ${show(theirs[k], 300)} at ${rev.slice(0, 10)}`];
}

describe(`the jumper on #1069's fixture levels, which declare no hazards, played by the playtest of ${PLAYTEST_PACKAGE}`, () => {
  it('#6001.b7067404 on the gap course at jitter 0 and 15, the take-off course and the wide course, each of the jumper\'s 20 runs records a track equal byte for byte to the one the merge base\'s replica records from the same run', async () => {
    const runs = await runsAtChange();
    for (const r of runs.filter((x) => x.level.moves)) expect(botEntries(r.reply).length, `${r.level.name} run ${r.i}: the jumper writes entries with the writer bot`).toBeGreaterThan(0);
    const base = await playedAtBase(runs.map((r) => ({ ...r.call, piece: pieceOf(r.at) })));
    const { rev } = baseDrive();
    none(runs.flatMap((r, k) => trackDiffering(r, base[k], rev)), `every run's track at the change is the merge base's (${rev}), byte for byte`);
  }, TIMEOUT); // deadline: deep-drive built at the change and at the merge base, 80 runs and their replays at the change, the same 80 runs at the merge base

  it('#6001.b7067404 on the gap course at jitter 0 and 15, the take-off course and the wide course, the jumper plays no copy in any of its 20 runs: each run\'s play lists its copies, and the list is empty', async () => {
    const runs = await runsAtChange();
    none(runs.flatMap((r) => {
      const what = `${r.level.name} run ${r.i} (seed ${r.seed})`;
      const copies = r.reply['copies'];
      if (!Array.isArray(copies)) return [`${what}: its play lists no copies (copies is ${show(copies)}; the reply holds ${Object.keys(r.reply).join(', ')})`];
      return copies.length ? [`${what}: the jumper played copies on a level with no hazards: ${show(copies, 400)}`] : [];
    }), 'the jumper plays no copy on a level that declares no hazards');
  }, TIMEOUT); // deadline: deep-drive built at the change, 80 runs and their replays
});
