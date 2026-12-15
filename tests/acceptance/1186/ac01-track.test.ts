import { describe, expect, it } from 'vitest';
import {
  CLIP, DOC, RATES, Script, TIMEOUT, atSeconds, checkpointsOf, clipCamera, criterion, handOf, inconclusive, logicOf, lost, mirrorClip, named, names, none, numbersAt, obj, on, prebuild,
  presented, referenceMac, runShow, scenario, show, suiteOf, trackOf, useTemp, type Held, type JsonObject,
} from './helpers.ts';
import { CONTROL, HANDS, HANDS_BYTES, handsPiece } from './fixtures.ts';

const CRITERION = "A clip recorded for this test of one hand held open, then closed to a fist, then pinching, for 20 s, played through `camera.clip` into a replica of a fixture piece whose logic counts entries and records each hand's side and its wrist's mean x, gives one input track by hash at 30, 60 and 120 fps on the reference Mac; every entry is 111 B, the side is the person's own on the clip and on its mirror image, and the fixture replays from the track with the camera backend removed to the same full-state hashes; a planted backend that stamps each entry at the step that reads it gives different hashes at 30 and 120 fps and fails the hands@1 part, naming the class";
const AC = criterion(1, CRITERION);

prebuild('clip');
const temp = useTemp();

const D = DOC(1);
const PLANTED = 'input_hands_stamps_at_read_step';
const PRESS = atSeconds(1);
const STEPS = 22 * 60;
const LAST = STEPS - 1;
const RIGHT = 1;
const U16 = 65_535;

interface Played { held: Held; steps: ReturnType<typeof logicOf>; checkpoints: ReturnType<typeof checkpointsOf>; trackRaw: JsonObject[] }
function play(file: string, mirrored: boolean, what: string): Played {
  const evidence = temp();
  const s = new Script();
  const shown = s.present(D, handsPiece(evidence));
  s.press(CONTROL, PRESS);
  const track = s.track(D, atSeconds(22));
  const logic = s.logic(D, STEPS);
  const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls, { camera: clipCamera(file, mirrored) }), what);
  presented(r[shown]!, `the fixture piece (${what})`);
  const held = trackOf(r[track]!, `${what}: the track`);
  return { held, steps: logicOf(r[logic]!, `${what}: the logic`), checkpoints: checkpointsOf(r[logic]!, `${what}: the logic`), trackRaw: held.raw };
}
function suiteOn(file: string, mirrored: boolean, what: string, planted?: string): ReturnType<typeof suiteOf> {
  const evidence = temp();
  const s = new Script();
  s.present(D, handsPiece(evidence));
  const suite = s.call({ call: 'seam_suite', seam: 'input', class: HANDS, doc: D, clip: { file, mirrored } });
  const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls), what, { planted });
  return suiteOf(r[suite]!, what);
}
function entryFailures(p: Played, what: string): string[] {
  const failures: string[] = [];
  const entries = on(p.held, CONTROL);
  if (entries.length === 0) failures.push(`${what}: the hands control holds no entry`);
  for (const e of entries) {
    const h = handOf(e);
    const bytes = e.bytes === null ? null : Buffer.from(e.bytes, 'hex');
    if (!bytes || bytes.length !== HANDS_BYTES) failures.push(`${what}: ${named(e)} is ${bytes ? bytes.length : 'no'} bytes, want ${HANDS_BYTES}`);
    if (!h || h.points.length !== 21) { failures.push(`${what}: ${named(e)} holds ${h ? h.points.length : 'no'} points, want 21: ${show(e.value, 300)}`); continue; }
    if (bytes && bytes.length === HANDS_BYTES && (bytes[0] !== h.hand || bytes[1] !== h.side || bytes[3] !== h.flags || bytes.readUInt16LE(6) !== h.points[0]!.x)) failures.push(`${what}: ${named(e)}'s bytes ${e.bytes} don't hold its value ${show(e.value, 300)} in the layout's order`);
    if (!lost(h) && h.side !== RIGHT) failures.push(`${what}: ${named(e)} has side ${h.side}, want ${RIGHT}, the person's right hand the clip shows`);
    if (h.points.some((q) => !Number.isInteger(q.x) || !Number.isInteger(q.y) || q.x < 0 || q.x > U16 || q.y < 0 || q.y > U16)) failures.push(`${what}: ${named(e)} holds a point outside the image`);
  }
  return failures.slice(0, 12);
}
function logicFailures(p: Played, what: string): { failures: string[]; wrist: number } {
  const failures: string[] = [];
  const entries = numbersAt(p.steps, LAST, 'rules.entries')[0]!;
  const sides = numbersAt(p.steps, LAST, 'rules.side');
  const wrists = numbersAt(p.steps, LAST, 'rules.wrist_x');
  if (entries !== on(p.held, CONTROL).length) failures.push(`${what}: the logic counted ${entries} entries, the track holds ${on(p.held, CONTROL).length}`);
  const seen = [0, 1, 2, 3].filter((h) => wrists[h]! >= 0);
  if (seen.length === 0) failures.push(`${what}: the logic saw no hand: sides ${show(sides)}, wrist means ${show(wrists)}`);
  for (const h of seen) {
    if (sides[h] !== RIGHT) failures.push(`${what}: the logic records hand ${h}'s side as ${sides[h]}, want ${RIGHT}, the person's right`);
    if (wrists[h]! < 0.42 * U16 || wrists[h]! > 0.58 * U16) failures.push(`${what}: the logic records hand ${h}'s wrist at a mean x of ${wrists[h]} (1/65,535 of the image), want the clip's middle, within 0.08 of 0.5`);
  }
  return { failures, wrist: seen.length ? wrists[seen[0]!]! : NaN };
}

describe(`${AC} the drawn clip through camera.clip, its rates, its mirror and its replay`, () => {
  it(`${AC} the clip played through camera.clip into a replica of the fixture piece gives one input track by hash at 30, 60 and 120 fps on the reference Mac`, () => {
    const mirror = mirrorClip(temp());
    const failures: string[] = [];
    for (const [file, mirrored, what] of [[CLIP, false, 'the clip'], [mirror, true, 'its mirror image']] as const) {
      const suite = suiteOn(file, mirrored, `the hands@1 part on ${what}`);
      for (const rate of RATES) if (suite.tracks[rate]!.entries === 0) failures.push(`${what} at ${rate} fps: the replica's track holds no entry`);
      const hashes = RATES.map((rate) => suite.tracks[rate]!.hash);
      if (new Set(hashes).size !== 1) failures.push(`${what}: the replica's track hashes at 30, 60 and 120 fps are ${hashes.join(', ')}, want one`);
      if (suite.status !== 'PASS') failures.push(`${what}: the hands@1 part is ${suite.status}: ${show(suite.failures)}`);
    }
    none(failures, 'the clip at three rates');
    const elsewhere = referenceMac();
    if (elsewhere) inconclusive(`one track by hash at three rates held here, but the criterion reads it on the reference Mac: ${elsewhere}`);
  }, TIMEOUT);

  it(`${AC} every entry is 111 B, the side is the person's own on the clip and on its mirror image, and the logic records each hand's side and its wrist's mean x`, () => {
    const straight = play(CLIP, false, 'the clip');
    const mirrored = play(mirrorClip(temp()), true, 'its mirror image, played as a mirrored camera');
    const a = logicFailures(straight, 'the clip');
    const b = logicFailures(mirrored, 'its mirror image');
    const failures = [...entryFailures(straight, 'the clip'), ...entryFailures(mirrored, 'its mirror image'), ...a.failures, ...b.failures];
    if (!(Math.abs(a.wrist - b.wrist) <= 0.02 * U16)) failures.push(`the wrist's mean x is ${a.wrist} on the clip and ${b.wrist} on its mirror image played as a mirrored camera, want the same place in selfie space within 0.02 of the image`);
    none(failures, 'the entries and the logic on the clip and its mirror image');
  }, TIMEOUT);

  it(`${AC} the fixture replays from the track with the camera backend removed to the same full-state hashes`, () => {
    const live = play(CLIP, false, 'the clip');
    const evidence = temp();
    const s = new Script();
    const shown = s.present(D, handsPiece(evidence));
    const replay = s.logic(D, STEPS, { track: live.trackRaw });
    const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls), 'the fixture replayed from the track with no camera in the scenario');
    presented(r[shown]!, 'the fixture piece with no camera');
    const again = checkpointsOf(r[replay]!, 'the replay');
    expect(Object.keys(live.checkpoints), 'the live run holds full-state hashes for the logic item rules').toContain('rules');
    expect(live.checkpoints['rules']!.length, 'the live run holds full-state hashes for rules').toBeGreaterThan(0);
    expect(again, 'the replay from the track, with no camera, has the live run\'s full-state hashes, item by item, by step and deep_hash').toEqual(live.checkpoints);
  }, TIMEOUT);

  it(`${AC} a planted backend that stamps each entry at the step that reads it gives different hashes at 30 and 120 fps and fails the hands@1 part, naming the class`, () => {
    const suite = suiteOn(CLIP, false, `the hands@1 part on the planted ${PLANTED}`, PLANTED);
    expect(suite.tracks['30']!.entries, 'the planted backend still writes entries at 30 fps').toBeGreaterThan(0);
    expect(suite.tracks['30']!.hash, 'the planted backend gives different track hashes at 30 and 120 fps').not.toBe(suite.tracks['120']!.hash);
    expect(suite.status, `the hands@1 part fails on the planted backend: ${show(suite.raw, 800)}`).toBe('FAIL');
    expect(suite.failures.some((f) => names(f, HANDS)), `a failure names the class ${HANDS}: ${show(suite.failures)}`).toBe(true);
    expect(obj(suite.raw, 'the reply')['part'], `the failing part is ${HANDS}'s`).toBe(HANDS);
  }, TIMEOUT);
});
