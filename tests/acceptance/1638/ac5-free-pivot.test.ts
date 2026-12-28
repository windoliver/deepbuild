import { describe, expect, it } from 'vitest';
import { Script, TIMEOUT, atSeconds, cameraOf, criterion, deg, dist, dot, fmt, length, none, presented, random, runShow, scenario, sub, upOf, useShow, useTemp } from './helpers.ts';
import { ORBIT, turntable } from './fixtures.ts';

const CRITERION = "`pivot: free` turns about the target with no pole: 1,000 random drags keep the target distance within 1e-9 m and the up vector unit length within 1e-9, and a drag over the pole doesn't flip the view";
const AC = criterion(5, CRITERION);

const bin = useShow();
const temp = useTemp();
const DRAGS = 1000;
const POLE_DRAGS = 4;
const POLE_STEP = 4;
const POLE_PX = 180;

describe(`${AC} pivot: free`, () => {
  it(`${AC} after each of 1,000 random drags the eye is 8 m from the unmoved target within 1e-9 m and the up vector has unit length within 1e-9`, () => {
    const f = turntable(1, { pivot: 'free' });
    const s = new Script();
    const shown = s.present(f.id, f.document);
    const start = s.scope(atSeconds(0.5));
    const next = random(1638);
    const reads: { i: number; drag: string }[] = [];
    for (let k = 0; k < DRAGS; k++) {
      const from: [number, number] = [40 + Math.round(next() * 360), 40 + Math.round(next() * 160)];
      const by: [number, number] = [Math.round(next() * 120 - 60), Math.round(next() * 120 - 60)];
      if (Math.abs(by[0]) + Math.abs(by[1]) < 8) by[0] += 8;
      const when = atSeconds(1 + 0.06 * k);
      s.drag(from, by, when, { steps: 2, span: atSeconds(0.04) });
      reads.push({ i: s.scope(when + atSeconds(0.04) + 1), drag: `drag ${k + 1} from ${fmt(from, 0)} by ${fmt(by, 0)} px` });
    }
    const r = runShow(bin(), scenario(temp(), f.id, s.calls), 'AC5 1,000 random drags');
    presented(r[shown], 'the crate with pivot: free');
    const eye = cameraOf(r[start], 'AC5 before the drags').position;
    const failures: string[] = [];
    let turned = 0;
    for (const { i, drag } of reads) {
      const p = cameraOf(r[i], `AC5 after ${drag}`);
      const up = upOf(p, `AC5 after ${drag}`);
      const d = dist(p.position, p.target);
      if (!(Math.abs(d - ORBIT.distance) <= 1e-9)) failures.push(`after ${drag} the eye is ${d} m from the target, want 8 m within 1e-9 m`);
      if (!(dist(p.target, ORBIT.target) <= 1e-9)) failures.push(`after ${drag} the target is ${fmt(p.target, 12)}, not ${fmt(ORBIT.target)}: the drag did not turn about the target`);
      if (!(Math.abs(length(up) - 1) <= 1e-9)) failures.push(`after ${drag} the up vector ${fmt(up, 12)} has length ${length(up)}`);
      turned = Math.max(turned, dist(p.position, eye));
    }
    none(failures, 'AC5 the distance and the up vector over 1,000 random drags');
    expect(turned, 'AC5 the random drags carry the eye at least 4 m from where it started').toBeGreaterThan(4);
  }, TIMEOUT);

  it(`${AC} a vertical drag of 180° over the pole carries the eye over it with the up vector turning smoothly, never flipping`, () => {
    const f = turntable(2, { pivot: 'free' }, { orbit: { elevation: 0 } });
    const s = new Script();
    const shown = s.present(f.id, f.document);
    const start = s.scope(atSeconds(0.5));
    const reads: { i: number; move: string }[] = [];
    let when = atSeconds(1);
    for (let d = 0; d < POLE_DRAGS; d++) {
      const x = 300;
      s.down([x, 30], when);
      for (let k = 1; k <= POLE_PX / POLE_STEP; k++) {
        when += atSeconds(0.01);
        s.move([x, 30 + k * POLE_STEP], when);
        reads.push({ i: s.scope(when + 1), move: `drag ${d + 1}, move ${k} (${(d * POLE_PX + k * POLE_STEP)} px down)` });
      }
      when += atSeconds(0.01);
      s.up([x, 30 + POLE_PX], when);
      when += atSeconds(0.1);
    }
    const r = runShow(bin(), scenario(temp(), f.id, s.calls), 'AC5 a drag over the pole');
    presented(r[shown], 'the crate with pivot: free, level');
    const p0 = cameraOf(r[start], 'AC5 before the drag');
    let up = upOf(p0, 'AC5 before the drag');
    const failures: string[] = [];
    let last = p0;
    for (const { i, move } of reads) {
      const p = cameraOf(r[i], `AC5 after ${move}`);
      const next = upOf(p, `AC5 after ${move}`);
      const angle = deg(Math.acos(Math.max(-1, Math.min(1, dot(up, next) / (length(up) * length(next))))));
      if (!(angle < 10)) failures.push(`at ${move} the up vector turns ${angle.toFixed(3)}° in one ${POLE_STEP} px move, from ${fmt(up)} to ${fmt(next)}: the view flips`);
      up = next;
      last = p;
    }
    const before = sub(p0.position, p0.target);
    const after = sub(last.position, last.target);
    if (!(before[0] * after[0] + before[2] * after[2] < 0)) failures.push(`after 720 px of vertical drag the eye is on the same side of the target (${fmt(before)} then ${fmt(after)}): it never crossed the pole`);
    none(failures, 'AC5 a drag over the pole');
  }, TIMEOUT);
});
