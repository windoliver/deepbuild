import { describe, expect, it } from 'vitest';
import { FLICKS, Script, TIMEOUT, arr, at, atSeconds, cameraOf, criterion, none, poseText, presented, runShow, scenario, str, turnBetween, useShow, useTemp, type Pose } from './helpers.ts';
import { turntable } from './fixtures.ts';

const CRITERION = "`idle_turn {after: 4, rate: 6}` starts turning only after 4 s with no input, stops on any input within one frame, holds still under reduced motion, and leaves the input track's hash and every golden unchanged";
const AC = criterion(2, CRITERION);

const bin = useShow();
const temp = useTemp();
const IDLE = { after: 4, rate: 6 };
const FRAME = FLICKS / 60;
const LAST_INPUT = atSeconds(1);
const STOP_AT = LAST_INPUT + atSeconds(8);
const STILL = [0.5, 2, 3.99];
const TURNING = [4.5, 5, 7];
const STOPPED = [FRAME, atSeconds(2), atSeconds(3.9)];

interface Idled { still: Pose[]; turning: Pose[]; stopped: Pose[] }
function idle(reducedMotion: boolean): Idled {
  const f = turntable(2, { idle_turn: { ...IDLE } });
  const s = new Script();
  const shown = s.present(f.id, f.document);
  s.move([100, 100], LAST_INPUT);
  const still = STILL.map((t) => s.scope(LAST_INPUT + atSeconds(t)));
  const turning = TURNING.map((t) => s.scope(LAST_INPUT + atSeconds(t)));
  s.move([120, 100], STOP_AT);
  const stopped = STOPPED.map((t) => s.scope(STOP_AT + t));
  const what = `AC2 idle_turn {after: 4, rate: 6}${reducedMotion ? ' under reduced motion' : ''}`;
  const r = runShow(bin(), scenario(temp(), f.id, s.calls, { reducedMotion }), what);
  presented(r[shown], `${what}: the crate`);
  const read = (list: number[], label: string): Pose[] => list.map((i, k) => cameraOf(r[i], `${what}: ${label} ${k}`));
  return { still: read(still, 'still'), turning: read(turning, 'turning'), stopped: read(stopped, 'stopped') };
}

interface Session { azimuth: number; hash: string; entries: number; goldens: string[] }
const GOLDEN_AT = [0, 5, 9.5].map(atSeconds);
function session(used: boolean): Session {
  const f = turntable(3, { idle_turn: { ...IDLE } }, { mark: true });
  const s = new Script();
  const shown = s.present(f.id, f.document);
  s.input({ type: 'control', control: 'mark', value: true }, atSeconds(1.5));
  s.input({ type: 'control', control: 'mark', value: false }, atSeconds(3.5));
  if (!used) for (let t = 5; t <= 9; t += 2) s.move([100 + t, 100], atSeconds(t));
  const held = s.scope(atSeconds(9.5));
  const track = s.track(f.id, atSeconds(10));
  const goldens = GOLDEN_AT.map((t, k) => s.golden(f.id, t, atSeconds(10.1 + 0.1 * k)));
  const what = `AC2 the session with the idle turn ${used ? 'used' : 'kept from starting by pointer moves'}`;
  const r = runShow(bin(), scenario(temp(), f.id, s.calls), what);
  presented(r[shown], `${what}: the crate with a document-class toggle`);
  return {
    azimuth: cameraOf(r[held], `${what}: at 9.5 s`).azimuth,
    hash: str(at(r[track], 'hash'), `${what}: the track's hash`),
    entries: arr(at(r[track], 'track'), `${what}: the track`).length,
    goldens: goldens.map((i, k) => str(at(arr(at(r[i], 'snapshots'), `${what}: the golden at ${GOLDEN_AT[k]! / FLICKS} s`)[0], 'sha256'), `${what}: the golden's sha256`)),
  };
}

describe(`${AC} idle_turn {after: 4, rate: 6}`, () => {
  it(`${AC} the camera holds still for 4 s after the last input, then turns at 6°/s, stops within one frame of the next input, and holds still throughout under reduced motion`, () => {
    const live = idle(false);
    const held = idle(true);
    const failures: string[] = [];
    const ref = live.still[0]!;
    live.still.forEach((p, k) => { if (JSON.stringify(p.raw) !== JSON.stringify(ref.raw)) failures.push(`${STILL[k]} s after the last input the pose is ${poseText(p)}, not the pose at 0.5 s ${poseText(ref)}: it turned before 4 s with no input`); });
    const [started, five, seven] = live.turning.map((p) => turnBetween(ref.azimuth, p.azimuth));
    if (!(Math.abs(started!) > 0)) failures.push(`4.5 s after the last input the azimuth is still ${live.turning[0]!.azimuth}°: the idle turn has not started`);
    const rate = (seven! - five!) / 2;
    if (!(Math.abs(Math.abs(rate) - IDLE.rate) <= 5e-7)) failures.push(`between 5 s and 7 s after the last input the azimuth turns ${seven! - five!}°, a rate of ${rate}°/s, want ±6°/s within 1e-6° over the 2 s`);
    const turningAtStop = live.turning[2]!.azimuth + Math.sign(rate) * IDLE.rate * 1;
    const [first, ...later] = live.stopped;
    if (!(Math.abs(turnBetween(turningAtStop, first!.azimuth)) <= IDLE.rate / 60 + 1e-6)) failures.push(`one frame after the input at 9 s the azimuth is ${first!.azimuth}°, more than one frame's turn (0.1°) from the ${turningAtStop}° it was turning through`);
    later.forEach((p, k) => { if (JSON.stringify(p.raw) !== JSON.stringify(first!.raw)) failures.push(`${[2, 3.9][k]} s after the input at 9 s the pose is ${poseText(p)}, not the pose one frame after it ${poseText(first!)}: it did not stop within one frame`); });
    [...held.still, ...held.turning, ...held.stopped].forEach((p, k) => { if (JSON.stringify(p.raw) !== JSON.stringify(held.still[0]!.raw)) failures.push(`under reduced motion reading ${k} is ${poseText(p)}, not the still pose ${poseText(held.still[0]!)}`); });
    none(failures, 'AC2 the idle turn starts, stops and holds');
  }, TIMEOUT);

  it(`${AC} a session whose camera turns while idle has the same input track hash and the same goldens as one kept from turning`, () => {
    const used = session(true);
    const unused = session(false);
    expect(Math.abs(turnBetween(unused.azimuth, used.azimuth)), `the session left idle turns its camera by 9.5 s (azimuth ${used.azimuth}° against ${unused.azimuth}° kept from idling)`).toBeGreaterThan(1);
    expect(unused.entries, 'the session is real: its track holds the two toggle entries').toBe(2);
    const failures: string[] = [];
    if (used.hash !== unused.hash) failures.push(`the input track's hash is ${used.hash} with the idle turn used, ${unused.hash} without`);
    GOLDEN_AT.forEach((t, k) => { if (used.goldens[k] !== unused.goldens[k]) failures.push(`the golden at ${t / FLICKS} s is ${used.goldens[k]} with the idle turn used, ${unused.goldens[k]} without`); });
    none(failures, 'AC2 the idle turn leaves the track and the goldens unchanged');
  }, TIMEOUT);
});
