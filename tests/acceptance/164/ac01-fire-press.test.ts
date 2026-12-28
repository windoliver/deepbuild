import { describe, it } from 'vitest';
import {
  BALL_AT, CRITERIA, FRAME, PLANTED, SPEED, Script, TIMEOUT, bakeOf, docId, entryTime, failsNaming, firePressJudgesFailTheirPlants, frameFailures, keptOf, labDoc, launchFailures,
  none, placeOf, presented, runShow, sameSteps, secs, setFailures, tourOf, useBins, useFolders, type Bake, type Kept, type Planted, type Press, type V3,
} from './helpers.ts';

const ID = CRITERIA[1];
const bin = useBins(['deep-show']);
const folder = useFolders();
const [LAB, TOURED] = [docId(1), docId(2)];
const PRESSED_AT = secs(2.004);
const WIND_AT = secs(4.0021);
const FRAMES = [0, 60, 120, 121, 150, 180, 208, 240];

interface Read { press: Press; pressed: Bake; kept: Kept[]; moved: Bake; toured: Bake; windAt: number; final: Bake; frames: { t: number; pos: V3 | null }[] }
function read(planted?: Planted): Read {
  const s = new Script();
  const shown = s.present(LAB, labDoc({ title: 'The launch lab', wind: true }));
  const tour = s.present(TOURED, labDoc({ title: 'The launch lab on its tour', wind: true, tour: tourOf({ angle: [[0.5, 45]], speed: [[1, SPEED]], fire: [[2.004, true]] }) }));
  s.enter('p1', 'angle', 45, secs(0.5));
  s.enter('p1', 'speed', SPEED, secs(1));
  const press = s.enter('p1', 'fire', true, PRESSED_AT);
  const pressed = s.world(LAB);
  const kept = s.bake(LAB);
  s.enter('p1', 'angle', 30, secs(2.5));
  const moved = s.world(LAB);
  const wind = s.enter('p1', 'wind', 8, WIND_AT);
  s.enter('p1', 'wind', 8, secs(4.1));
  const final = s.world(LAB);
  const toured = s.world(TOURED);
  const frames = FRAMES.map((f) => s.frame(LAB, f * FRAME, [BALL_AT]));
  const r = runShow(bin('deep-show'), folder(), { docs: [LAB, TOURED], ...(planted ? { planted } : {}) }, s.calls);
  presented(r[shown]!, 'the launch lab');
  presented(r[tour]!, 'the launch lab with a tour of the same entries');
  return {
    press: { t: entryTime(r[press]!, 'fire', 'the fire press'), deg: 45, speed: SPEED },
    pressed: bakeOf(r[pressed]!, 'the lab after the press'), kept: keptOf(r[kept]!, 'the bake after the press'),
    moved: bakeOf(r[moved]!, 'the lab after the angle slider moved to 30°'), toured: bakeOf(r[toured]!, 'the lab on its tour'),
    windAt: entryTime(r[wind]!, 'wind', 'the wind slider moved to 8 m/s'), final: bakeOf(r[final]!, 'the lab after every entry'),
    frames: FRAMES.map((f, i) => ({ t: f * FRAME, pos: placeOf(r[frames[i]!]!, BALL_AT, `the session's frame ${f}`) })),
  };
}
let kept: Read | undefined;
const clean = (): Read => (kept ??= read());

describe(`${ID} a fire press derives one launch from the sliders, and derived inputs follow from the track`, () => {
  it(`${ID} a press at 2.004 s derives one launch at step 241, the first at or after its flick, at (10 cos 45°, 10 sin 45°, 0) m/s, the ball first touches the floor at 10.19 m within 0.1 m, and the session's frames draw that flight`, () => {
    firePressJudgesFailTheirPlants();
    const r = clean();
    none(launchFailures(r.press, { ...r.pressed, kept: r.kept }, 'fire', 'control:fire', null, 'the press'), 'the press derives one launch read from the angle and speed sliders, and the ball lands at 10.19 m');
    none(frameFailures(r.frames, r.final.bodies['ball'] ?? [], 'the session'), 'the session the press was made in draws the ball where the bake on its track has it');
  }, TIMEOUT);

  it(`${ID} moving the angle slider to 30° after the press leaves that flight's step hashes unchanged`, () => {
    firePressJudgesFailTheirPlants();
    const r = clean();
    none(launchFailures(r.press, r.pressed, 'fire', 'control:fire', null, 'the press'), 'the flight the hashes are of');
    none(sameSteps(r.pressed.hashes, r.moved.hashes, 'the flight before and after the angle slider moved to 30°'), 'the launch read the sliders at its press\'s flick');
  }, TIMEOUT);

  it(`${ID} a tour replaying the same control entries gives identical step hashes`, () => {
    firePressJudgesFailTheirPlants();
    const r = clean();
    none(launchFailures(r.press, r.toured, 'fire', 'control:fire', null, 'the tour'), 'the tour\'s press launches the ball as yours did');
    none(sameSteps(r.pressed.hashes, r.toured.hashes, 'your presses against the tour of the same entries'), 'derived inputs follow from the entries, whoever wrote them');
  }, TIMEOUT);

  it(`${ID} a wind slider moved to 8 m/s derives exactly one set input, on the first step at or after the change`, () => {
    firePressJudgesFailTheirPlants();
    const r = clean();
    none(setFailures(r.windAt, 8, 'breeze', r.final.kept, 'the wind slider'), 'two entries of the wind slider at 8 m/s derive one set');
  }, TIMEOUT);

  it(`${ID} a planted derivation that reads the sliders as they stand at the end of the track (${PLANTED.latestControls}) changes the flight when the angle moves, and fails naming the step`, () => {
    firePressJudgesFailTheirPlants();
    const r = read(PLANTED.latestControls);
    failsNaming(sameSteps(clean().pressed.hashes, r.moved.hashes, 'the flight before and after the angle slider moved to 30°'), [/step \d+'s hash differs/], PLANTED.latestControls);
  }, TIMEOUT);
});
