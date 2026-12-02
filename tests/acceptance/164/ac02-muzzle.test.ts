import { describe, expect, it } from 'vitest';
import {
  BALL_AT, CRITERIA, MM, MUZZLE, OLD_PLACE, PLANTED, SPEED, STEP, Script, TIMEOUT, bakeOf, docId, entryTime, failsNaming, firstStepAtOrAfter, fmt, labDoc, launchFailures,
  muzzleFailures, muzzleJudgeFailsItsPlants, none, off, placeOf, presented, runShow, secs, useBins, useFolders, type Bake, type Planted, type Press, type V3,
} from './helpers.ts';

const ID = CRITERIA[2];
const bin = useBins(['deep-show']);
const folder = useFolders();
const LAB = docId(1);
const PRESSED_AT = secs(2.004);
const QUARTERS = [1, 2, 3];

interface Read { press: Press; bake: Bake; step: number; before: V3 | null; after: V3 | null; between: { t: number; pos: V3 | null }[] }
function read(planted?: Planted): Read {
  const step = firstStepAtOrAfter(PRESSED_AT);
  const s = new Script();
  const shown = s.present(LAB, labDoc({ title: 'The launcher lab', from: true }));
  s.enter('p1', 'angle', 45, secs(0.5));
  s.enter('p1', 'speed', SPEED, secs(1));
  const press = s.enter('p1', 'fire', true, PRESSED_AT);
  const world = s.world(LAB);
  const before = s.frame(LAB, step * STEP, [BALL_AT]);
  const between = QUARTERS.map((q) => s.frame(LAB, step * STEP + (q * STEP) / 4, [BALL_AT]));
  const after = s.frame(LAB, (step + 1) * STEP, [BALL_AT]);
  const r = runShow(bin('deep-show'), folder(), { docs: [LAB], ...(planted ? { planted } : {}) }, s.calls);
  presented(r[shown]!, 'the launcher lab, whose launch takes from: launcher#muzzle');
  return {
    press: { t: entryTime(r[press]!, 'fire', 'the fire press'), deg: 45, speed: SPEED }, bake: bakeOf(r[world]!, 'the launcher lab after the press'), step,
    before: placeOf(r[before]!, BALL_AT, `the frame at step ${step}`), after: placeOf(r[after]!, BALL_AT, `the frame at step ${step + 1}`),
    between: QUARTERS.map((q, i) => ({ t: step * STEP + (q * STEP) / 4, pos: placeOf(r[between[i]!]!, BALL_AT, `the frame ${q} quarters into step ${step}`) })),
  };
}
function placedFailures(r: Read): string[] {
  const ball = r.bake.bodies['ball'] ?? [];
  const [old, next] = [ball[r.step], ball[r.step + 1]];
  if (!old || !next) return [`the bake holds no state of the ball after steps ${r.step} and ${r.step + 1}`];
  const failures = launchFailures(r.press, r.bake, 'fire', 'control:fire', MUZZLE, 'the press');
  if (off(old.pos, OLD_PLACE) > MM) failures.push(`before step ${r.step} the resting ball is at ${fmt(old.pos)}, not where it rested, ${fmt(OLD_PLACE)}`);
  if (!r.before || off(r.before, old.pos) > 1e-5) failures.push(`the frame at step ${r.step} draws the ball at ${r.before ? fmt(r.before) : 'no place'}, not its old place ${fmt(old.pos)}`);
  if (!r.after || off(r.after, next.pos) > 1e-5) failures.push(`the frame at step ${r.step + 1} draws the ball at ${r.after ? fmt(r.after) : 'no place'}, not ${fmt(next.pos)}, one step of flight from the muzzle`);
  return failures;
}
const betweenFailures = (r: Read): string[] => {
  const ball = r.bake.bodies['ball'] ?? [];
  const [old, next] = [ball[r.step], ball[r.step + 1]];
  return old && next ? muzzleFailures(r.between, old.pos, MUZZLE, next.pos, 'the launch from the muzzle') : ['the bake holds no state of the ball about the launch'];
};
let kept: Read | undefined;
const clean = (): Read => (kept ??= read());

describe(`${ID} a launch from launcher#muzzle places the resting ball at the muzzle, and no frame draws it between its two places`, () => {
  it(`${ID} the press's launch places the resting ball at the muzzle at the start of step 241: one step later it is one step of flight from the muzzle, and it lands 10.19 m from it`, () => {
    muzzleJudgeFailsItsPlants();
    const r = clean();
    expect(off(OLD_PLACE, MUZZLE), 'the fixture: the ball rests 2 m from the muzzle').toBeGreaterThan(1.9);
    none(placedFailures(r), 'the ball is placed at the muzzle at the start of the launch\'s step');
  }, TIMEOUT);

  it(`${ID} no frame between that step and the one before draws the ball anywhere but its old or its new place`, () => {
    muzzleJudgeFailsItsPlants();
    const r = clean();
    none(placedFailures(r), 'the jump the frames lie across');
    none(betweenFailures(r), 'the frames a quarter, a half and three quarters of the way through the step');
  }, TIMEOUT);

  it(`${ID} a planted output that blends the ball across the jump (${PLANTED.blendsFrames}) fails, naming the frame`, () => {
    muzzleJudgeFailsItsPlants();
    failsNaming(betweenFailures(read(PLANTED.blendsFrames)), ['neither its old place', 'the frame at'], PLANTED.blendsFrames);
  }, TIMEOUT);
});
