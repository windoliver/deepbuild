import { describe, expect, it } from 'vitest';
import { CENTRE, Script, TIMEOUT, atSeconds, cameraOf, criterion, dot, fmt, length, none, presented, random, runShow, scenario, secondsOf, sub, turnBetween, unit, upOf, useShow, useTemp, type Pose } from './helpers.ts';
import { FIELD_BOUNDS, FLY_SPEED, field } from './fixtures.ts';

const CRITERION = "`move: fly {speed: 5}` moves along the view direction at 5 m/s within 1e-6 m/s and never leaves the pan bounds, and 1,000 random inputs leave the camera's basis orthonormal within 1e-9";
const AC = criterion(4, CRITERION);

const bin = useShow();
const temp = useTemp();
const FLY_FROM = atSeconds(1);
const FLY_TO = atSeconds(22);
const READS = Array.from({ length: 85 }, (_, k) => FLY_FROM + atSeconds(0.25 * k));
const KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE'];
const INPUTS = 1000;

function outside(p: Pose): string | null {
  const off = [0, 1, 2].filter((k) => p.position[k]! < FIELD_BOUNDS.min[k]! - 1e-9 || p.position[k]! > FIELD_BOUNDS.max[k]! + 1e-9);
  return off.length ? `the eye at ${fmt(p.position)} is outside the pan bounds ${fmt(FIELD_BOUNDS.min, 1)} to ${fmt(FIELD_BOUNDS.max, 1)}` : null;
}

describe(`${AC} flying over a field`, () => {
  it(`${AC} W held moves the eye along the view direction at 5 m/s within 1e-6 m/s, and 21 s of it never take the eye out of the pan bounds`, () => {
    const f = field(1);
    const s = new Script();
    const shown = s.present(f.id, f.document);
    s.click(CENTRE, atSeconds(0.5));
    s.key('KeyW', FLY_FROM, 'down');
    const reads = READS.map((t) => s.scope(t + 1));
    s.key('KeyW', FLY_TO, 'up');
    const r = runShow(bin(), scenario(temp(), f.id, s.calls), 'AC4 W held over the field');
    presented(r[shown], 'the field with move: fly {speed: 5} and pan bounds of its content');
    const poses = reads.map((i, k) => cameraOf(r[i], `AC4 at ${secondsOf(READS[k]!)} s`));
    const [a, b] = [poses[1]!, poses[4]!];
    const moved = sub(b.position, a.position);
    const speed = length(moved) / 0.75;
    const along = dot(unit(moved), unit(sub(a.target, a.position)));
    const failures: string[] = [];
    if (!(Math.abs(speed - FLY_SPEED) <= 1e-6)) failures.push(`between 0.25 s and 1 s of W the eye moves ${fmt(moved)} m, ${speed} m/s, want 5 m/s within 1e-6 m/s`);
    if (!(along >= 1 - 1e-9)) failures.push(`the eye moves along ${fmt(unit(moved))}, not the view direction ${fmt(unit(sub(a.target, a.position)))}`);
    poses.forEach((p, k) => { const o = outside(p); if (o) failures.push(`${secondsOf(READS[k]!)} s: ${o}`); });
    none(failures, 'AC4 the fly speed and the pan bounds');
    const last = poses[poses.length - 1]!;
    const touching = [0, 1, 2].some((k) => Math.abs(last.position[k]! - FIELD_BOUNDS.min[k]!) <= 1e-6 || Math.abs(last.position[k]! - FIELD_BOUNDS.max[k]!) <= 1e-6);
    expect(touching, `AC4 21 s of W at 5 m/s brings the eye to the pan bounds; it ends at ${fmt(last.position)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC} after each of 1,000 random look motions and key presses the camera's up is a unit vector perpendicular to its view direction within 1e-9, and the eye stays inside the pan bounds`, () => {
    const f = field(2);
    const s = new Script();
    const shown = s.present(f.id, f.document);
    s.click(CENTRE, atSeconds(0.5));
    s.motion([0, 0], atSeconds(0.6));
    const next = random(1638);
    const held = new Set<string>();
    const reads: { i: number; input: string }[] = [];
    for (let k = 0; k < INPUTS; k++) {
      const t = atSeconds(1 + 0.05 * k);
      let input: string;
      if (next() < 0.5) {
        const delta: [number, number] = [Math.round((next() * 60 - 30) * 4) / 4, Math.round((next() * 60 - 30) * 4) / 4];
        s.motion(delta, t);
        input = `motion ${fmt(delta, 2)} px`;
      } else {
        const code = KEYS[Math.floor(next() * KEYS.length)]!;
        const phase = held.has(code) ? 'up' : 'down';
        if (phase === 'up') held.delete(code); else held.add(code);
        s.key(code, t, phase);
        input = `${code} ${phase}`;
      }
      reads.push({ i: s.scope(t + 1), input: `input ${k + 1} (${input} at ${(1 + 0.05 * k).toFixed(2)} s)` });
    }
    const r = runShow(bin(), scenario(temp(), f.id, s.calls), 'AC4 1,000 random inputs in flight');
    presented(r[shown], 'the field with move: fly {speed: 5}');
    const failures: string[] = [];
    let first: Pose | null = null;
    let turned = 0;
    for (const { i, input } of reads) {
      const p = cameraOf(r[i], `AC4 after ${input}`);
      first ??= p;
      turned = Math.max(turned, Math.abs(turnBetween(first.azimuth, p.azimuth)) + Math.abs(p.elevation - first.elevation));
      const up = upOf(p, `AC4 after ${input}`);
      const forward = unit(sub(p.target, p.position));
      if (!(Math.abs(length(up) - 1) <= 1e-9)) failures.push(`after ${input} the up vector ${fmt(up, 12)} has length ${length(up)}`);
      if (!(Math.abs(dot(up, forward)) <= 1e-9)) failures.push(`after ${input} the up vector ${fmt(up, 12)} and the view direction ${fmt(forward, 12)} meet at a dot product of ${dot(up, forward)}`);
      const o = outside(p);
      if (o) failures.push(`after ${input}: ${o}`);
    }
    none(failures, 'AC4 the basis stays orthonormal and the eye inside the pan bounds');
    expect(turned, 'AC4 the random look motions turn the camera more than 10°').toBeGreaterThan(10);
  }, TIMEOUT);
});
