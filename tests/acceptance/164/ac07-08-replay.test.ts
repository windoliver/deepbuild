import { describe, expect, it } from 'vitest';
import {
  BALL_AT, BALL_ROT, CRITERIA, FRAME, PLANTED, SPEED, STEP, Script, TIMEOUT, bakeOf, childTime, docId, entryTime, failsNaming, flightOf, inSeconds, labDoc, landingTimes, none, off,
  placeOf, presented, replayFailures, replayJudgeFailsItsPlants, runShow, sameSteps, secs, useBins, useFolders, valuesOf, vecOr,
  type Bake, type JsonObject, type Planted, type Posed, type V3,
} from './helpers.ts';

const [ID7, ID8] = [CRITERIA[7], CRITERIA[8]];
const bin = useBins(['deep-show']);
const folder = useFolders();
const [REPLAYED, PLAIN, CUT, CUT_PLAIN] = [docId(1), docId(2), docId(3), docId(4)];
const PRESSED_AT = secs(2);
const SECOND_PRESS = secs(8);
const LANDS = PRESSED_AT + secs(flightOf(45));
const OFFSETS = [-1.45, -1, -0.5, -1 / 705_600_000, 0, 0.5, 2, 4, 6.5, 9, 10 - 1 / 60, 10, 10.5, 11.5];
const timesAbout = (landing: number): number[] => OFFSETS.map((o) => landing + Math.round(o * 705_600_000));
const CUT_TIMES = [secs(7.9), SECOND_PRESS, secs(8.25), secs(9)];
const PATHS = [BALL_AT, BALL_ROT];

interface Lab { bake: Bake; frames: Map<number, JsonObject> }
interface Read { pressed: number; again: number; labs: Record<string, Lab>; child: Map<number, V3 | null>; cutChild: Map<number, V3 | null>; flight: number; due: number }
function landingOf(planted?: Planted): number {
  const s = new Script();
  const shown = s.present(PLAIN, labDoc({ title: 'The lab with no replay' }));
  s.enter('p1', 'angle', 45, secs(0.5));
  s.enter('p1', 'speed', SPEED, secs(1));
  s.enter('p1', 'fire', true, PRESSED_AT);
  const world = s.world(PLAIN);
  const r = runShow(bin('deep-show'), folder(), { docs: [PLAIN], ...(planted ? { planted } : {}) }, s.calls);
  presented(r[shown]!, 'the lab without the replay');
  const landing = landingTimes(bakeOf(r[world]!, 'the lab after the press at 2 s').rows)[0];
  expect(landing, 'the press at 2.00 s launches the ball and it lands').toBeDefined();
  return landing!.t;
}
function read(planted?: Planted): Read {
  const DUE = landingOf(planted);
  const TIMES = timesAbout(DUE);
  const s = new Script();
  const docs: [string, boolean][] = [[REPLAYED, true], [PLAIN, false], [CUT, true], [CUT_PLAIN, false]];
  const shown = docs.map(([id, replay]) => s.present(id, labDoc({ title: replay ? 'The lab that replays each landing' : 'The lab with no replay', replay })));
  docs.forEach((_, k) => { s.enter(`p${k + 1}`, 'angle', 45, secs(0.5 + 0.01 * k)); s.enter(`p${k + 1}`, 'speed', SPEED, secs(1 + 0.01 * k)); });
  const press = docs.map((_, k) => s.enter(`p${k + 1}`, 'fire', true, PRESSED_AT));
  const second = [3, 4].map((k) => s.enter(`p${k}`, 'fire', true, SECOND_PRESS));
  const worlds = docs.map(([id]) => s.world(id));
  const frames = docs.map(([id], k) => (k < 2 ? TIMES : CUT_TIMES).map((t) => s.frame(id, t, PATHS)));
  const child = TIMES.map((t) => s.frame(PLAIN, childTime(t, [DUE], []), PATHS));
  const cutChild = CUT_TIMES.map((t) => s.frame(CUT_PLAIN, childTime(t, [DUE], [SECOND_PRESS]), PATHS));
  const r = runShow(bin('deep-show'), folder(), { docs: docs.map(([id]) => id), ...(planted ? { planted } : {}) }, s.calls);
  shown.forEach((i, k) => presented(r[i]!, docs[k]![1] ? 'the lab with replay {on: the ball\'s hits on the floor} beside a world that takes inputs' : 'the lab without the replay'));
  const labs: Record<string, Lab> = {};
  docs.forEach(([id], k) => {
    const times = k < 2 ? TIMES : CUT_TIMES;
    labs[id] = { bake: bakeOf(r[worlds[k]!]!, `the world of lab ${k + 1}`), frames: new Map(times.map((t, i) => [t, valuesOf(r[frames[k]![i]!]!, `lab ${k + 1} at ${inSeconds(t)}`)])) };
  });
  return {
    pressed: entryTime(r[press[0]!]!, 'fire', 'the press at 2 s'), again: entryTime(r[second[0]!]!, 'fire', 'the press at 8 s'), labs,
    child: new Map(TIMES.map((t, i) => [t, placeOf(r[child[i]!]!, BALL_AT, 'the plain lab at child time')])),
    cutChild: new Map(CUT_TIMES.map((t, i) => [t, placeOf(r[cutChild[i]!]!, BALL_AT, 'the plain lab with the second press at child time')])),
    flight: landingTimes(labs[REPLAYED]!.bake.rows)[0]?.t ?? Number.NaN, due: DUE,
  };
}
const posed = (lab: Lab): Posed[] => [...lab.frames].map(([t, v]) => ({ t, pos: vecOr(v[BALL_AT]) }));
function landedFailures(r: Read): string[] {
  const failures: string[] = [];
  if (r.pressed !== PRESSED_AT) failures.push(`the press is stamped ${inSeconds(r.pressed)}, not 2.00 s`);
  if (!(Math.abs(r.flight - LANDS) <= 2 * STEP)) failures.push(`the 45° launch pressed at 2.00 s lands at ${inSeconds(r.flight)}, not within two steps of ${inSeconds(LANDS)}`);
  if (r.flight !== r.due) failures.push(`the landing's flick is ${r.flight} in the lab with the replay and ${r.due} in the lab without it`);
  return failures;
}
function replayed(r: Read): string[] {
  const DUE = r.due;
  const lab = r.labs[REPLAYED]!;
  const failures = [...landedFailures(r), ...replayFailures(posed(lab), (child) => [...r.child].find(([t]) => childTime(t, [DUE], []) === child)?.[1] ?? null, [DUE], [], 'the lab')];
  const [early, late] = [lab.frames.get(DUE - secs(1)), lab.frames.get(DUE + secs(4))];
  const same = early && late && JSON.stringify(early[BALL_AT]) === JSON.stringify(late[BALL_AT]) && JSON.stringify(early[BALL_ROT]) === JSON.stringify(late[BALL_ROT]) && vecOr(early[BALL_AT]) !== null;
  if (!same) failures.push(`the ball's pose 4 s after the landing (${JSON.stringify(late ?? null)}) isn't its pose 1 s before it (${JSON.stringify(early ?? null)})`);
  const flying = vecOr(early?.[BALL_AT]);
  if (!flying || flying[1] < 1) failures.push(`1 s before the landing the ball is at ${JSON.stringify(flying)}, not in flight: the press never launched it in the session`);
  return failures;
}
const endedByPress = (r: Read): string[] => [
  ...(r.again === SECOND_PRESS ? [] : [`the second press is stamped ${inSeconds(r.again)}, not 8.00 s`]),
  ...replayFailures(posed(r.labs[CUT]!), (child) => [...r.cutChild].find(([t]) => childTime(t, [r.due], [SECOND_PRESS]) === child)?.[1] ?? null, [r.due], [SECOND_PRESS], 'the lab pressed again at 8 s'),
];
const unchanged = (r: Read): string[] => [
  ...sameSteps(r.labs[PLAIN]!.bake.hashes, r.labs[REPLAYED]!.bake.hashes, 'the run without replays against the run with them'),
  ...sameSteps(r.labs[CUT_PLAIN]!.bake.hashes, r.labs[CUT]!.bake.hashes, 'the run pressed again at 8 s, without replays against with them'),
];
let kept: Read | undefined;
const clean = (): Read => (kept ??= read());

describe(`${ID7} the replay preset shows the span around each landing at a quarter speed, and a press ends it`, () => {
  it(`${ID7} a 45° launch pressed at 2.00 s lands at 3.44 s, the lab shows child time 1.44 s + (t − 3.44 s) ÷ 4 from then until 10 s later and parent time after, the pose 4 s after the landing is the pose 1 s before it, and the check accepts the preset beside a world that takes inputs`, () => {
    replayJudgeFailsItsPlants();
    const r = clean();
    expect(timesAbout(r.due).every((t) => Number.isInteger(t)) && FRAME % STEP === 0, 'the fixture: every frame is read on a whole flick').toBe(true);
    none(replayed(r), 'fourteen frames from before the landing to after the replay, each against the lab without a replay at child time');
  }, TIMEOUT);

  it(`${ID7} a press during the replay ends it at that press's flick`, () => {
    replayJudgeFailsItsPlants();
    const r = clean();
    none(replayed(r), 'the replay the press ends');
    none(endedByPress(r), 'child time before 8.00 s and parent time from the press\'s flick');
  }, TIMEOUT);

  it(`${ID7} a planted replay that no entry ends (${PLANTED.deafReplay}) fails, naming the time`, () => {
    replayJudgeFailsItsPlants();
    failsNaming(endedByPress(read(PLANTED.deafReplay)), ['parent time', /at 8\.\d+ s/], PLANTED.deafReplay);
  }, TIMEOUT);
});

describe(`${ID8} a replay changes no world step`, () => {
  it(`${ID8} a run with replays and the same run without them give the same step count and step hashes`, () => {
    replayJudgeFailsItsPlants();
    const r = clean();
    expect(off(vecOr(r.labs[REPLAYED]!.frames.get(r.due + secs(4))?.[BALL_AT]) ?? [0, 0, 0], vecOr(r.labs[PLAIN]!.frames.get(r.due + secs(4))?.[BALL_AT]) ?? [0, 0, 0]), 'a replay runs: 4 s after the landing the two labs show the ball in different places').toBeGreaterThan(1);
    expect(r.labs[PLAIN]!.bake.hashes.length, 'the 16 s run holds 1,920 steps').toBe(1921);
    none(unchanged(r), 'the world steps to parent time whether or not a replay shows');
  }, TIMEOUT);

  it(`${ID8} a planted replay that holds the world while it shows (${PLANTED.stallsWorld}) fails, naming the step`, () => {
    replayJudgeFailsItsPlants();
    failsNaming(unchanged(read(PLANTED.stallsWorld)), [/step \d+'s hash differs|steps against/], PLANTED.stallsWorld);
  }, TIMEOUT);
});
