import { describe, expect, it } from 'vitest';
import { CENTRE, FLICKS, P2, Script, TIMEOUT, atSeconds, cameraOf, clearancesOf, criterion, dist, fmt, framesOf, lockOf, none, poseText, presented, runShow, scenario, secondsOf, sub, unit, useShow, useTemp, type Frame, type V3 } from './helpers.ts';
import { WALK, house, turntable } from './fixtures.ts';

const CRITERION = '`move: walk {eye: 1.6, radius: 0.3, speed: 1.4}` along a scripted 60 s key route through a fixture house keeps the eye 1.6 m above the floor within 1e-6 m and at least 0.3 m from every solid in every frame, read by the camera-paths clearance (#457). A planted walker with no clearance fails, naming the first frame inside. Keys and look reach the camera only while the piece has focus, and Esc ends a pointer lock as #543 defines';
const AC = criterion(3, CRITERION);

const bin = useShow();
const temp = useTemp();
const START = atSeconds(1);
const ROUTE: [string, number, number][] = [
  ['KeyW', 0, 5], ['KeyS', 5.5, 6], ['KeyD', 6.5, 6.5 + 2 / WALK.speed], ['KeyW', 8.5, 16.5], ['KeyS', 17, 18], ['KeyA', 18.5, 23.5],
  ['KeyD', 24, 25], ['KeyS', 25.5, 28.5], ['KeyD', 29, 35], ['KeyS', 35.5, 38.5], ['KeyW', 39, 40], ['KeyA', 40.5, 40.5 + 4.3 / WALK.speed],
  ['KeyS', 44, 50], ['KeyW', 51, 52], ['KeyA', 53, 55], ['KeyD', 56, 58],
];
const END: V3 = [0, WALK.eye, 5.2];
const END_AT = START + atSeconds(60);
const P2_CENTRE: [number, number] = [P2[0] + P2[2] / 2, P2[1] + P2[3] / 2];
const frameName = (f: Frame): string => `frame ${Math.round(f.vsync / (FLICKS / 60))} (t = ${secondsOf(f.t).toFixed(4)} s)`;

describe(`${AC} walking a fixture house`, () => {
  it(`${AC} a scripted 60 s key route through the house keeps the eye 1.6 m above the floor and at least 0.3 m from every solid in every frame, read by the camera-paths clearance, naming the first frame inside`, () => {
    const f = house(1);
    const s = new Script();
    const shown = s.present(f.id, f.document);
    s.click(CENTRE, atSeconds(0.5));
    for (const [code, from, to] of ROUTE) s.hold(code, START + atSeconds(from), START + atSeconds(to));
    const end = s.scope(END_AT + atSeconds(0.5));
    const read = s.presented(END_AT + atSeconds(0.6));
    const paths = s.paths(END_AT + atSeconds(0.7));
    const r = runShow(bin(), scenario(temp(), f.id, s.calls), 'AC3 the 60 s key route');
    presented(r[shown], 'the house with move: walk {eye: 1.6, radius: 0.3, speed: 1.4}');
    const frames = framesOf(r[read], 'AC3 the presented frames').filter((fr) => fr.t >= START && fr.t <= END_AT);
    const byVsync = new Map(clearancesOf(r[paths], 'AC3 camera_paths').map((c) => [c.vsync, c]));
    const failures: string[] = [];
    const inside: string[] = [];
    let least = Infinity;
    for (const fr of frames) {
      const height = fr.pose.position[1];
      if (!(Math.abs(height - WALK.eye) <= 1e-6)) failures.push(`${frameName(fr)}: the eye is ${height} m above the floor, not 1.6 m within 1e-6 m`);
      const c = byVsync.get(fr.vsync);
      if (!c) { failures.push(`${frameName(fr)}: the camera-paths clearance holds no reading for this frame`); continue; }
      least = Math.min(least, c.value);
      if (!(c.value >= WALK.radius - 1e-9)) inside.push(`${frameName(fr)}: the camera-paths clearance reads ${c.value.toFixed(6)} m to ${c.item} with the eye at ${fmt(fr.pose.position, 4)}, inside the 0.3 m radius`);
    }
    none(inside.length ? [`the first frame inside: ${inside[0]}`, ...inside.slice(1)] : [], 'AC3 the eye keeps at least 0.3 m from every solid in every frame');
    none(failures.slice(0, 20), 'AC3 the eye height and a clearance reading in every frame');
    const last = cameraOf(r[end], 'AC3 the end of the route');
    expect(frames.length, 'AC3 the route moves the camera in at least 1,800 of its 60 Hz frames').toBeGreaterThanOrEqual(1800);
    expect(least, 'AC3 the route presses the eye against a wall, so its least clearance comes within 0.05 m of the 0.3 m radius').toBeLessThanOrEqual(WALK.radius + 0.05);
    expect(dist(last.position, END), `AC3 the route ends at ${fmt(END, 3)}, through the doorway and back, at 1.4 m/s; it ends at ${poseText(last)}`).toBeLessThanOrEqual(0.05);
  }, TIMEOUT);

  it(`${AC} keys and look move the camera only while the house has focus, and Esc ends the pointer lock as #543 defines`, () => {
    const f = house(2);
    const g = turntable(3, {});
    const s = new Script();
    const shown = s.present(f.id, f.document);
    const beside = s.present(g.id, g.document);
    const before = s.scope(atSeconds(0.5));
    s.click(CENTRE, atSeconds(1));
    const locked = s.lock(atSeconds(1.1));
    s.motion([0, 0], atSeconds(1.2));
    s.motion([40, 0], atSeconds(1.3));
    const looked = s.scope(atSeconds(1.5));
    s.hold('KeyW', atSeconds(2), atSeconds(2.5));
    const walked = s.scope(atSeconds(3));
    const escAt = s.key('Escape', atSeconds(3.5));
    const released = s.lock(atSeconds(3.6));
    s.motion([40, 0], atSeconds(3.7));
    s.motion([40, 0], atSeconds(3.8));
    const afterEsc = s.scope(atSeconds(4));
    s.click(P2_CENTRE, atSeconds(4.5), 'p2');
    s.hold('KeyW', atSeconds(5), atSeconds(6));
    s.motion([40, 0], atSeconds(6.2));
    const unfocused = s.scope(atSeconds(6.5));
    s.click(CENTRE, atSeconds(7));
    s.hold('KeyW', atSeconds(7.5), atSeconds(8));
    const refocused = s.scope(atSeconds(8.5));
    const r = runShow(bin(), scenario(temp(), f.id, s.calls, { second: g.id }), 'AC3 focus, look and Esc');
    presented(r[shown], 'the house with move: walk');
    presented(r[beside], 'the crate in p2');
    const pose = (i: number, what: string) => cameraOf(r[i], `AC3 ${what}`);
    const [p0, p1, p2, p3, p4, p5] = [pose(before, 'before'), pose(looked, 'after the look'), pose(walked, 'after W'), pose(afterEsc, 'after Esc'), pose(unfocused, 'with focus in p2'), pose(refocused, 'with focus back')];
    const lock = lockOf(r[locked], 'AC3 after the press in the house');
    const free = lockOf(r[released], 'AC3 after Esc');
    const escT = s.calls[escAt]!['at'] as number;
    const failures: string[] = [];
    if (!lock.held) failures.push('a press in the walked house does not lock the pointer');
    if (!(dist(unit(sub(p1.target, p1.position)), unit(sub(p0.target, p0.position))) > 1e-3)) failures.push(`a look motion of 40 px while locked leaves the view direction at ${fmt(unit(sub(p1.target, p1.position)))}: look does not reach the camera`);
    const step = dist(p2.position, p1.position);
    if (!(Math.abs(step - WALK.speed * 0.5) <= 1e-6)) failures.push(`W held 0.5 s with focus moves the eye ${step} m, want 0.7 m`);
    if (free.held) failures.push('after Esc the pointer is still locked');
    if (!free.transcript.some((e) => e.event === 'release' && e.cause === 'esc' && e.t <= escT)) failures.push(`the lock transcript holds no release by Esc at its flick: ${JSON.stringify(free.transcript)}`);
    if (JSON.stringify(p3.raw) !== JSON.stringify(p2.raw)) failures.push(`motions after Esc move the camera: ${poseText(p2)} became ${poseText(p3)}`);
    if (JSON.stringify(p4.raw) !== JSON.stringify(p3.raw)) failures.push(`with keyboard focus in p2, W and a motion sent at the house move its camera: ${poseText(p3)} became ${poseText(p4)}`);
    const back = dist(p5.position, p4.position);
    if (!(Math.abs(back - WALK.speed * 0.5) <= 1e-6)) failures.push(`with focus back in the house, W held 0.5 s moves the eye ${back} m, want 0.7 m`);
    none(failures, 'AC3 keys and look reach the camera only with focus, and Esc releases the lock');
  }, TIMEOUT);
});
