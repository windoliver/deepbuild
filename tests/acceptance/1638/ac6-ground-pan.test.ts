import { describe, expect, it } from 'vitest';
import { CENTRE, Script, TIMEOUT, atSeconds, cameraOf, criterion, dist, fmt, none, poseText, presented, random, runShow, scenario, useShow, useTemp, type V2 } from './helpers.ts';
import { turntable } from './fixtures.ts';

const CRITERION = "`pan.on: ground` keeps the target's height bit for bit over 1,000 random pans; with `drag: pan` a primary drag pans and a secondary drag turns";
const AC = criterion(6, CRITERION);

const bin = useShow();
const temp = useTemp();
const PANS = 1000;
const USER = { pan: { on: 'ground', bounds: 'none' }, drag: 'pan' };
const TILTED = { orbit: { elevation: 35 } };

describe(`${AC} pan.on: ground with drag: pan`, () => {
  it(`${AC} after each of 1,000 random primary-drag pans the target's height is bit for bit the height it started at`, () => {
    const f = turntable(1, USER, TILTED);
    const s = new Script();
    const shown = s.present(f.id, f.document);
    const start = s.scope(atSeconds(0.5));
    const next = random(1638);
    const reads: { i: number; pan: string }[] = [];
    for (let k = 0; k < PANS; k++) {
      const from: V2 = [40 + Math.round(next() * 400), 30 + Math.round(next() * 180)];
      const by: V2 = [Math.round(next() * 80 - 40), Math.round(next() * 80 - 40)];
      if (Math.abs(by[0]) + Math.abs(by[1]) < 8) by[1] += 8;
      const when = atSeconds(1 + 0.06 * k);
      s.drag(from, by, when, { steps: 2, span: atSeconds(0.04) });
      reads.push({ i: s.scope(when + atSeconds(0.04) + 1), pan: `pan ${k + 1} from ${fmt(from, 0)} by ${fmt(by, 0)} px` });
    }
    const r = runShow(bin(), scenario(temp(), f.id, s.calls), 'AC6 1,000 random pans');
    presented(r[shown], 'the crate with pan.on: ground and drag: pan');
    const p0 = cameraOf(r[start], 'AC6 before the pans');
    const failures: string[] = [];
    let moved = 0;
    for (const { i, pan } of reads) {
      const p = cameraOf(r[i], `AC6 after ${pan}`);
      if (!Object.is(p.target[1], p0.target[1])) failures.push(`after ${pan} the target's height is ${p.target[1]}, not bit for bit ${p0.target[1]}`);
      moved = Math.max(moved, Math.hypot(p.target[0] - p0.target[0], p.target[2] - p0.target[2]));
    }
    none(failures, "AC6 the target's height over 1,000 ground pans");
    expect(moved, 'AC6 the random pans carry the target at least 1 m across the ground').toBeGreaterThan(1);
  }, TIMEOUT);

  it(`${AC} a primary drag moves the target and keeps the view's angles; a secondary drag turns the view and keeps the target`, () => {
    const f = turntable(2, USER, TILTED);
    const s = new Script();
    const shown = s.present(f.id, f.document);
    const start = s.scope(atSeconds(0.5));
    s.drag(CENTRE, [80, 0], atSeconds(1));
    const panned = s.scope(atSeconds(1.5));
    s.drag(CENTRE, [80, 0], atSeconds(2), { button: 'secondary' });
    const turned = s.scope(atSeconds(2.5));
    const r = runShow(bin(), scenario(temp(), f.id, s.calls), 'AC6 a primary and a secondary drag');
    presented(r[shown], 'the crate with pan.on: ground and drag: pan');
    const [p0, p1, p2] = [cameraOf(r[start], 'AC6 before'), cameraOf(r[panned], 'AC6 after the primary drag'), cameraOf(r[turned], 'AC6 after the secondary drag')];
    const failures: string[] = [];
    if (!(dist(p1.target, p0.target) > 0.1)) failures.push(`a primary drag of 80 px leaves the target at ${fmt(p1.target)}: it does not pan (${poseText(p1)})`);
    if (p1.azimuth !== p0.azimuth || p1.elevation !== p0.elevation) failures.push(`a primary drag turns the view from azimuth ${p0.azimuth}, elevation ${p0.elevation} to ${p1.azimuth}, ${p1.elevation}`);
    if (!(Math.abs(p2.azimuth - p1.azimuth) > 1)) failures.push(`a secondary drag of 80 px leaves the azimuth at ${p2.azimuth}: it does not turn`);
    if (JSON.stringify(p2.target) !== JSON.stringify(p1.target)) failures.push(`a secondary drag moves the target from ${fmt(p1.target, 12)} to ${fmt(p2.target, 12)}`);
    none(failures, 'AC6 with drag: pan, a primary drag pans and a secondary drag turns');
  }, TIMEOUT);
});
