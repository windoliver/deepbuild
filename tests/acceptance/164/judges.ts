export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];

export const CRITERIA = {
  1: '#164.89937301', 2: '#164.cb619a8d', 3: '#164.1aa8da94', 4: '#164.204915f5', 5: '#164.a4eae435', 6: '#164.1560bc51',
  7: '#164.5367fc5d', 8: '#164.a8ac429e', 9: '#164.ee499ec7', 10: '#164.1402cec2', 11: '#164.cd0ad6e1', 12: '#164.a92cdba9',
  13: '#164.30d41db3', 14: '#164.aea80ecb', 15: '#164.6320b07b', 16: '#164.ce790cc1',
} as const;

export const FLICKS = 705_600_000;
export const MS = FLICKS / 1000;
export const WORLD_HZ = 120;
export const STEP = FLICKS / WORLD_HZ;
export const FPS = 60;
export const FRAME = FLICKS / FPS;
export const RATE = 48_000;
export const SAMPLE = FLICKS / RATE;
export const G = 9.81;
export const RADIUS = 0.1;
export const SPEED = 10;
export const MM = 1e-3;

export const secs = (s: number): number => Math.round(s * FLICKS);
export const inSeconds = (flicks: number): string => `${(flicks / FLICKS).toFixed(4)} s`;
export const firstStepAtOrAfter = (flicks: number, step: number = STEP): number => Math.floor((flicks + step - 1) / step);
export const sampleAt = (flicks: number): number => Math.floor((flicks + SAMPLE - 1) / SAMPLE);
export const rad = (deg: number): number => (deg * Math.PI) / 180;
export const launchVelocity = (deg: number, speed: number = SPEED): V3 => [speed * Math.cos(rad(deg)), speed * Math.sin(rad(deg)), 0];
export const rangeOf = (deg: number, speed: number = SPEED): number => (speed * speed * Math.sin(2 * rad(deg))) / G;
export const flightOf = (deg: number, speed: number = SPEED): number => (2 * speed * Math.sin(rad(deg))) / G;
export const LANDING_WITHIN = 0.1;

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3): number => Math.sqrt(dot(a, a));
export const unit = (a: V3): V3 => mul(a, 1 / len(a));
export const off = (a: V3, b: V3): number => len(sub(a, b));
export const fmt = (a: readonly number[], digits = 4): string => `(${a.map((x) => x.toFixed(digits)).join(', ')})`;

export interface State { pos: V3; linear: V3 }
export interface Row { step: number; kind: string; a: string; b: string | null; point: V3 | null; speed: number | null; tags: string[] }
export interface Kept { step: number; kind: string; target: string; input: string; from: string; data: JsonObject }
export interface Bake { hashes: string[]; bodies: Record<string, State[]>; rows: Row[]; kept: Kept[] }

export const landingsOf = (rows: readonly Row[], ball = 'ball', floor = 'floor'): Row[] =>
  rows.filter((r) => r.kind === 'hit' && [r.a, r.b].includes(ball) && [r.a, r.b].includes(floor));
export const keptText = (kept: readonly Kept[]): string =>
  kept.map((k) => `${k.kind} of ${k.target} at step ${k.step} by ${k.input} from ${k.from}`).join(', ') || 'none';
const vecOf = (v: JsonValue | undefined): V3 | null =>
  Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number') ? (v as V3) : null;

export class JudgeDefect extends Error {}
function mustPass(failures: readonly string[], what: string): void {
  if (failures.length > 0) throw new JudgeDefect(`the judge fails a set it must pass (${what}): ${failures.slice(0, 3).join(' | ')}`);
}
function mustFail(failures: readonly string[], naming: string, what: string): void {
  if (failures.length === 0) throw new JudgeDefect(`the judge passes a planted set it must fail (${what})`);
  if (!failures.join('\n').includes(naming)) throw new JudgeDefect(`the judge's failure on a planted set (${what}) doesn't name "${naming}": ${failures.slice(0, 3).join(' | ')}`);
}

export function firstDifferentStep(a: readonly string[], b: readonly string[]): number | null {
  const n = Math.min(a.length, b.length);
  for (let k = 0; k < n; k++) if (a[k] !== b[k]) return k;
  return a.length === b.length ? null : n;
}
export function sameSteps(a: readonly string[], b: readonly string[], what: string): string[] {
  const failures: string[] = [];
  if (a.length === 0) failures.push(`${what}: the first run holds no step hash`);
  if (a.length !== b.length) failures.push(`${what}: ${a.length - 1} steps against ${b.length - 1} steps`);
  const k = firstDifferentStep(a, b);
  if (k !== null && k < Math.min(a.length, b.length)) failures.push(`${what}: step ${k}'s hash differs (${a[k]} against ${b[k]})`);
  return failures;
}

export interface Press { t: number; deg: number; speed: number }
export function launchFailures(press: Press, bake: Bake, input: string, from: string, start: V3 | null, what: string): string[] {
  const failures: string[] = [];
  const step = firstStepAtOrAfter(press.t);
  const want = launchVelocity(press.deg, press.speed);
  const mine = bake.kept.filter((k) => k.kind === 'launch' && k.target === 'ball' && k.step >= step - 2 && k.step <= step + 2);
  if (mine.length !== 1) failures.push(`${what}: the press at ${inSeconds(press.t)} derives ${mine.length} launches of the ball about step ${step}, not one: ${keptText(bake.kept)}`);
  const launch = mine[0];
  if (launch) {
    if (launch.step !== step) failures.push(`${what}: the launch is at step ${launch.step}, not ${step}, the first step at or after the press's flick (${inSeconds(press.t)})`);
    if (launch.input !== input || launch.from !== from) failures.push(`${what}: the launch is the input ${launch.input} from ${launch.from}, not ${input} from ${from}`);
    const linear = vecOf(launch.data['linear']);
    if (!linear || off(linear, want) > 1e-6) failures.push(`${what}: the launch's linear is ${JSON.stringify(launch.data['linear'] ?? null)}, not ${fmt(want, 6)} m/s, ${press.speed} m/s at ${press.deg}°`);
  }
  const ball = bake.bodies['ball'] ?? [];
  const before = ball[step];
  const after = ball[step + 1];
  if (!before || !after) return [...failures, `${what}: the bake holds no state of the ball after steps ${step} and ${step + 1}`];
  if (len(before.linear) > 0.05) failures.push(`${what}: after ${step} steps, before the launch applies, the ball moves at ${fmt(before.linear)} m/s`);
  if (Math.abs(after.linear[0] - want[0]) > 1e-3 || Math.abs(after.linear[1] - (want[1] - G / WORLD_HZ)) > 0.02 || Math.abs(after.linear[2]) > 1e-3) {
    failures.push(`${what}: after step ${step + 1} the ball moves at ${fmt(after.linear)} m/s, not ${fmt(want)} m/s less one step of gravity`);
  }
  if (start) {
    const placed = add(start, mul(want, 1 / WORLD_HZ));
    if (off(after.pos, placed) > 2 * MM) failures.push(`${what}: after step ${step + 1} the ball is at ${fmt(after.pos)}, not one step of flight from ${fmt(start)}, where step ${step} starts it`);
  }
  const landing = landingsOf(bake.rows).find((r) => r.step > step);
  if (!landing || !landing.point) failures.push(`${what}: the ball never hits the floor after step ${step}`);
  else {
    const x0 = start ? start[0] : before.pos[0];
    const x = landing.point[0] - x0;
    if (Math.abs(x - rangeOf(press.deg, press.speed)) > LANDING_WITHIN) failures.push(`${what}: the ball first touches the floor ${x.toFixed(3)} m from its launch, at step ${landing.step}, not ${rangeOf(press.deg, press.speed).toFixed(2)} m within ${LANDING_WITHIN} m`);
  }
  return failures;
}

export function frameFailures(frames: readonly { t: number; pos: V3 | null }[], ball: readonly State[], what: string): string[] {
  const failures: string[] = [];
  let moved = false;
  for (const f of frames) {
    const k = f.t / STEP;
    const state = Number.isInteger(k) ? ball[k] : undefined;
    if (!state) { failures.push(`${what}: the frame at ${inSeconds(f.t)} is on no step of the bake`); continue; }
    if (!f.pos) { failures.push(`${what}: the frame at ${inSeconds(f.t)} reads no place for the ball`); continue; }
    if (off(f.pos, state.pos) > 1e-5) failures.push(`${what}: the frame at ${inSeconds(f.t)} draws the ball at ${fmt(f.pos)}, and the bake has it at ${fmt(state.pos)} after step ${k}`);
    if (off(f.pos, ball[0]!.pos) > 0.5) moved = true;
  }
  if (!moved) failures.push(`${what}: no frame draws the ball away from where it rests, so the press never launched it in the session`);
  return failures;
}

export function setFailures(changedAt: number, value: number, target: string, kept: readonly Kept[], what: string): string[] {
  const sets = kept.filter((k) => k.kind === 'set');
  const step = firstStepAtOrAfter(changedAt);
  const failures: string[] = [];
  if (sets.length !== 1) failures.push(`${what}: the slider moved to ${value} derives ${sets.length} set inputs, not exactly one: ${keptText(kept)}`);
  for (const s of sets.slice(0, 1)) {
    if (s.step !== step) failures.push(`${what}: the set is at step ${s.step}, not ${step}, the first step at or after the change (${inSeconds(changedAt)})`);
    if (s.target !== target || s.data['value'] !== value) failures.push(`${what}: the set gives ${s.target} the value ${JSON.stringify(s.data['value'] ?? null)}, not ${target} the value ${value}`);
  }
  return failures;
}

export function flightBake(press: Press, steps: number, start: V3 = [0, RADIUS, 0], rest: V3 = start): Bake {
  const at = firstStepAtOrAfter(press.t);
  const v = launchVelocity(press.deg, press.speed);
  const ball: State[] = [];
  const rows: Row[] = [];
  let landed: V3 | null = null;
  for (let k = 0; k <= steps; k++) {
    if (k <= at) { ball.push({ pos: [...rest], linear: [0, 0, 0] }); continue; }
    if (landed) { ball.push({ pos: [...landed], linear: [0, 0, 0] }); continue; }
    const tau = (k - at) / WORLD_HZ;
    const pos: V3 = [start[0] + v[0] * tau, start[1] + v[1] * tau - 0.5 * G * tau * tau, 0];
    if (pos[1] <= start[1] && k > at + 1) {
      landed = [start[0] + rangeOf(press.deg, press.speed), start[1], 0];
      rows.push({ step: k, kind: 'hit', a: 'ball', b: 'floor', point: [landed[0], 0, 0], speed: v[1], tags: [] });
      ball.push({ pos: [...landed], linear: [0, 0, 0] });
    } else ball.push({ pos, linear: [v[0], v[1] - G * tau, 0] });
  }
  const kept: Kept[] = [{ step: at, kind: 'launch', target: 'ball', input: 'fire', from: 'control:fire', data: { linear: v } }];
  return { hashes: ball.map((s, k) => `${k}:${s.pos.map((x) => x.toFixed(6)).join(',')}`), bodies: { ball }, rows, kept };
}

export function firePressJudgesFailTheirPlants(): void {
  const press: Press = { t: secs(2.004), deg: 45, speed: SPEED };
  const clean = flightBake(press, 720);
  const frames = (b: Bake): { t: number; pos: V3 }[] => [0, 120, 150, 240].map((f) => ({ t: f * FRAME, pos: b.bodies['ball']![2 * f]!.pos }));
  mustPass(launchFailures(press, clean, 'fire', 'control:fire', null, 'clean'), 'a 45° launch');
  mustPass(frameFailures(frames(clean), clean.bodies['ball']!, 'clean'), 'the frames of a 45° launch');
  mustFail(launchFailures(press, { ...clean, kept: [...clean.kept, { ...clean.kept[0]!, step: 242 }] }, 'fire', 'control:fire', null, 'two'), '2 launches', 'two launches for one press');
  mustFail(launchFailures(press, { ...clean, kept: [{ ...clean.kept[0]!, step: 240 }] }, 'fire', 'control:fire', null, 'early'), 'not 241', 'a launch at the step before the flick');
  mustFail(launchFailures(press, { ...clean, kept: [{ ...clean.kept[0]!, data: { linear: launchVelocity(30) } }] }, 'fire', 'control:fire', null, 'angle'), 'linear', 'a launch at another angle');
  mustFail(launchFailures(press, flightBake({ ...press, deg: 30 }, 720), 'fire', 'control:fire', null, 'short'), 'first touches the floor', 'a flight that lands at 8.83 m');
  mustFail(launchFailures(press, { ...clean, kept: [] }, 'fire', 'control:fire', null, 'none'), '0 launches', 'no launch');
  const still = { ...clean, bodies: { ball: clean.bodies['ball']!.map(() => clean.bodies['ball']![0]!) } };
  mustFail(frameFailures(frames(still), clean.bodies['ball']!, 'still'), 'never launched it in the session', 'a session whose ball never moves');
  mustPass(sameSteps(clean.hashes, [...clean.hashes], 'same'), 'equal step hashes');
  const other = clean.hashes.map((h, k) => (k >= 300 ? `${h}!` : h));
  mustFail(sameSteps(clean.hashes, other, 'changed'), 'step 300', 'step hashes that differ from step 300');
  mustFail(sameSteps(clean.hashes, clean.hashes.slice(0, 100), 'short'), 'steps against', 'a shorter run');
  const set: Kept = { step: 481, kind: 'set', target: 'breeze', input: 'wind', from: 'control:wind', data: { value: 8 } };
  mustPass(setFailures(secs(4.0021), 8, 'breeze', [set], 'clean'), 'one set');
  mustFail(setFailures(secs(4.0021), 8, 'breeze', [set, { ...set, step: 492 }], 'twice'), '2 set inputs', 'a set for each entry');
  mustFail(setFailures(secs(4.0021), 8, 'breeze', [{ ...set, step: 480 }], 'early'), 'not 481', 'a set at the step before');
  mustFail(setFailures(secs(4.0021), 8, 'breeze', [], 'none'), '0 set inputs', 'no set');
}

export function muzzleFailures(drawn: readonly { t: number; pos: V3 | null }[], old: V3, muzzle: V3, next: V3, what: string): string[] {
  const failures: string[] = [];
  const along = sub(next, muzzle);
  for (const f of drawn) {
    if (!f.pos) { failures.push(`${what}: the frame at ${inSeconds(f.t)} reads no place for the ball`); continue; }
    const u = Math.min(1, Math.max(0, dot(sub(f.pos, muzzle), along) / Math.max(dot(along, along), 1e-12)));
    const flown = off(f.pos, add(muzzle, mul(along, u)));
    if (off(f.pos, old) > MM && flown > MM) failures.push(`${what}: the frame at ${inSeconds(f.t)} draws the ball at ${fmt(f.pos)}, neither its old place ${fmt(old)} nor on its way from the muzzle ${fmt(muzzle)}`);
  }
  if (drawn.length < 3) failures.push(`${what}: fewer than three frames lie between the two steps`);
  return failures;
}
export function muzzleJudgeFailsItsPlants(): void {
  const old: V3 = [-2, RADIUS, 0];
  const muzzle: V3 = [0, RADIUS, 0];
  const next = add(muzzle, mul(launchVelocity(45), 1 / WORLD_HZ));
  const at = (pos: V3, k: number): { t: number; pos: V3 } => ({ t: 241 * STEP + (k * STEP) / 4, pos });
  mustPass(muzzleFailures([at(old, 1), at(old, 2), at(old, 3)], old, muzzle, next, 'held'), 'the old place held');
  mustPass(muzzleFailures([at(muzzle, 1), at(add(muzzle, mul(sub(next, muzzle), 0.5)), 2), at(next, 3)], old, muzzle, next, 'new'), 'the new place');
  const blend = (u: number): V3 => add(old, mul(sub(next, old), u));
  mustFail(muzzleFailures([at(blend(0.25), 1), at(blend(0.5), 2), at(blend(0.75), 3)], old, muzzle, next, 'blend'), 'neither its old place', 'a blend across the jump');
  mustFail(muzzleFailures([at(old, 1)], old, muzzle, next, 'few'), 'fewer than three', 'one frame');
}

export type Plane = 'ground' | 'view';
export interface Swept { step: number; ray: { origin: V3; dir: V3 }; px: [number, number] }
export function grabFailures(plane: Plane, eye: V3, axis: V3, grabbed: V3, grabStep: number, swept: readonly Swept[], kept: readonly Kept[], what: string): string[] {
  const failures: string[] = [];
  const of = (kind: string): Kept[] => kept.filter((k) => k.kind === kind && k.target === 'ball');
  const [grabs, moves, releases] = [of('grab'), of('move'), of('release')];
  if (grabs.length !== 1 || grabs[0]!.step !== grabStep) failures.push(`${what}: the press derives ${grabs.length} grabs (${grabs.map((g) => `step ${g.step}`).join(', ') || 'none'}), not one at step ${grabStep}`);
  if (releases.length !== 1) failures.push(`${what}: the release derives ${releases.length} releases, not one`);
  if (moves.length !== swept.length) failures.push(`${what}: the sweep's ${swept.length} move entries derive ${moves.length} moves`);
  const spread = Math.max(...swept.map((s) => s.px[0]), -Infinity) - Math.min(...swept.map((s) => s.px[0]), Infinity);
  if (swept.length < 4 || !(spread >= 200)) failures.push(`${what}: the pointer's sweep holds ${swept.length} moves over ${Number.isFinite(spread) ? spread : 0} px, not four or more across 200 px of the view`);
  const depth = dot(sub(grabbed, eye), axis);
  moves.forEach((m, i) => {
    const to = vecOf(m.data['to']);
    const name = `${what}: move ${i} at step ${m.step}`;
    if (!to) { failures.push(`${name} has no target: ${JSON.stringify(m.data)}`); return; }
    const rays = swept.filter((s) => s.step === m.step);
    const onRay = rays.some((s) => len(cross(sub(to, s.ray.origin), unit(s.ray.dir))) <= MM && dot(sub(to, s.ray.origin), s.ray.dir) > 0);
    if (!onRay) failures.push(`${name}: its target ${fmt(to)} isn't on the pointer's ray of that step`);
    if (plane === 'ground' && Math.abs(to[1] - grabbed[1]) > MM) failures.push(`${name}: under plane ground its target's height is ${to[1].toFixed(4)} m, not the grab point's ${grabbed[1].toFixed(4)} m within 1 mm`);
    if (plane === 'view' && Math.abs(dot(sub(to, eye), axis) - depth) > MM) failures.push(`${name}: under plane view its target is ${dot(sub(to, eye), axis).toFixed(4)} m along the camera's axis, not the grab point's ${depth.toFixed(4)} m within 1 mm`);
  });
  return failures;
}
export function meetPlane(ray: { origin: V3; dir: V3 }, through: V3, normal: V3): V3 {
  const k = dot(sub(through, ray.origin), normal) / dot(ray.dir, normal);
  return add(ray.origin, mul(ray.dir, k));
}
export function grabJudgeFailsItsPlants(): void {
  const eye: V3 = [0, 5, 10];
  const grabbed: V3 = [0, 1, 0];
  const axis = unit(sub(grabbed, eye));
  const rays = [[-0.2, -0.4, -1], [-0.1, -0.35, -1], [0.05, -0.45, -1], [0.2, -0.3, -1], [0.3, -0.42, -1]].map((d, i): Swept => ({ step: 250 + 2 * i, ray: { origin: eye, dir: unit(d as V3) }, px: [200 + 100 * i, 300] }));
  const keptOn = (normal: V3): Kept[] => [
    { step: 241, kind: 'grab', target: 'ball', input: 'hold', from: 'control:hand', data: { point: [0, 0, 0] } },
    ...rays.map((s): Kept => ({ step: s.step, kind: 'move', target: 'ball', input: 'drag', from: 'control:hand', data: { to: meetPlane(s.ray, grabbed, normal) } })),
    { step: 262, kind: 'release', target: 'ball', input: 'drop', from: 'control:hand', data: {} },
  ];
  const [level, facing] = [keptOn([0, 1, 0]), keptOn(axis)];
  mustPass(grabFailures('ground', eye, axis, grabbed, 241, rays, level, 'ground'), 'targets on the level plane');
  mustPass(grabFailures('view', eye, axis, grabbed, 241, rays, facing, 'view'), 'targets on the view plane');
  mustFail(grabFailures('ground', eye, axis, grabbed, 241, rays, facing, 'ground'), 'under plane ground its target\'s height', 'view-plane targets under ground');
  mustFail(grabFailures('view', eye, axis, grabbed, 241, rays, level, 'view'), 'along the camera\'s axis', 'level targets under view');
  const stuck = level.map((k) => (k.kind === 'move' ? { ...k, data: { to: grabbed } } : k));
  mustFail(grabFailures('ground', eye, axis, grabbed, 241, rays, stuck, 'stuck'), 'isn\'t on the pointer\'s ray', 'targets that never leave the grab point');
  mustFail(grabFailures('ground', eye, axis, grabbed, 241, rays, [...level, level[0]!], 'twice'), '2 grabs', 'a grab for each entry');
  mustFail(grabFailures('ground', eye, axis, grabbed, 241, rays.slice(0, 2), level.filter((k, i) => k.kind !== 'move' || i <= 2), 'short'), 'not four or more', 'a sweep of two moves');
}

export interface Landing { t: number; x: number }
export const landingTimes = (rows: readonly Row[]): Landing[] => landingsOf(rows).map((r) => ({ t: r.step * STEP, x: r.point ? r.point[0] : Number.NaN }));
export function landingFailures(landings: readonly Landing[], presses: readonly Press[], from: number, what: string): string[] {
  const failures: string[] = [];
  if (landings.length !== presses.length) failures.push(`${what}: ${presses.length} presses make ${landings.length} landings`);
  presses.forEach((p, i) => {
    const l = landings[i];
    if (!l) return;
    const want = rangeOf(p.deg, p.speed);
    if (!(Math.abs(l.x - from - want) <= LANDING_WITHIN)) failures.push(`${what}: landing ${i + 1} is ${(l.x - from).toFixed(3)} m from the launcher, not ${want.toFixed(2)} m within ${LANDING_WITHIN} m`);
    const due = firstStepAtOrAfter(p.t) * STEP + secs(flightOf(p.deg, p.speed));
    if (Math.abs(l.t - due) > 2 * STEP) failures.push(`${what}: landing ${i + 1} is at ${inSeconds(l.t)}, not within two steps of ${inSeconds(due)}, the launch's step plus its time of flight`);
  });
  return failures;
}
export interface Shown { t: number; readout: number | null; rows: number[] | null; text: string }
export function readoutFailures(shown: readonly Shown[], landings: readonly Landing[], fallback: number, what: string): string[] {
  const failures: string[] = [];
  for (const s of shown) {
    const past = landings.filter((l) => l.t <= s.t);
    const want = past.length > 0 ? past[past.length - 1]!.x : fallback;
    const at = `${what}: at ${inSeconds(s.t)}, ${past.length} landing${past.length === 1 ? '' : 's'} in`;
    if (s.readout === null || Math.abs(s.readout - want) > 0.005) failures.push(`${at}, the readout shows ${JSON.stringify(s.text)}, not ${want.toFixed(3)} m`);
    if (!s.rows) { failures.push(`${at}, the chart's rows can't be read`); continue; }
    if (s.rows.length !== past.length) failures.push(`${at}, the chart holds ${s.rows.length} rows, not ${past.length}`);
    past.forEach((l, i) => { if (s.rows![i] !== undefined && Math.abs(s.rows![i]! - l.x) > 1e-4) failures.push(`${at}, the chart's row ${i} holds ${s.rows![i]}, not its landing's ${l.x}`); });
  }
  if (shown.length === 0) failures.push(`${what}: no frame was read`);
  return failures;
}
export function sameWhenSought(played: ReadonlyMap<number, string>, sought: ReadonlyMap<number, string>, what: string): string[] {
  const failures: string[] = [];
  for (const [t, was] of played) {
    const now = sought.get(t);
    if (now !== was) failures.push(`${what}: sought to ${inSeconds(t)} the session shows ${now ?? 'nothing'}, and played to it ${was}`);
  }
  if (played.size === 0) failures.push(`${what}: nothing was played`);
  return failures;
}
export function landingsJudgesFailTheirPlants(): void {
  const presses: Press[] = [{ t: secs(1), deg: 30, speed: SPEED }, { t: secs(4), deg: 45, speed: SPEED }, { t: secs(7), deg: 60, speed: SPEED }];
  const landings = presses.map((p): Landing => ({ t: firstStepAtOrAfter(p.t + secs(flightOf(p.deg))) * STEP, x: rangeOf(p.deg) }));
  const showAt = (t: number, lag = 0): Shown => {
    const past = landings.filter((l) => l.t + lag <= t);
    const value = past.length > 0 ? past[past.length - 1]!.x : 0;
    return { t, readout: value, rows: past.map((l) => l.x), text: `${value} m` };
  };
  const times = landings.flatMap((l) => [l.t - 1, l.t, l.t + secs(0.5)]);
  mustPass(landingFailures(landings, presses, 0, 'clean'), 'the three ranges');
  mustPass(readoutFailures(times.map((t) => showAt(t)), landings, 0, 'clean'), 'a readout and a chart that follow the landings');
  mustFail(landingFailures(landings.map((l) => ({ ...l, x: rangeOf(45) })), presses, 0, 'same'), 'landing 1 is', 'every landing at 10.19 m');
  mustFail(landingFailures(landings.slice(0, 2), presses, 0, 'two'), '3 presses make 2 landings', 'a missing landing');
  mustFail(readoutFailures(times.map((t) => showAt(t, FRAME)), landings, 0, 'late'), 'the readout shows', 'a readout one frame late');
  mustFail(readoutFailures(times.map((t) => ({ ...showAt(t), rows: landings.map((l) => l.x) })), landings, 0, 'ahead'), 'the chart holds 3 rows', 'rows from landings after t');
  mustFail(readoutFailures(times.map((t) => ({ ...showAt(t), rows: showAt(t).rows!.map(() => 10.19) })), landings, 0, 'literal'), 'the chart\'s row 0', 'rows that hold another value');
  const played = new Map(times.map((t) => [t, JSON.stringify(showAt(t))]));
  mustPass(sameWhenSought(played, new Map(played), 'same'), 'a seek that shows what play showed');
  mustFail(sameWhenSought(played, new Map(times.map((t) => [t, JSON.stringify(showAt(landings[2]!.t))])), 'kept'), 'sought to', 'a seek that keeps the last rows');
}

export function seriesFailures(t: number, ts: readonly number[] | null, vs: readonly number[] | null, heights: readonly number[], sample: number, keep: number | null, what: string): string[] {
  if (!ts || !vs) return [`${what}: at ${inSeconds(t)} the series' rows can't be read`];
  const last = Math.floor(t / STEP);
  const want: number[] = [];
  for (let k = sample; k <= last; k += sample) if (keep === null || k * STEP > t - keep) want.push(k);
  const failures: string[] = [];
  const at = `${what}: at ${inSeconds(t)}`;
  if (ts.length !== want.length || vs.length !== want.length) failures.push(`${at} the series holds ${ts.length} rows, not ${want.length}: one every ${sample} steps${keep === null ? '' : `, the last ${inSeconds(keep)} of them`}`);
  const wrong = want.findIndex((k, i) => ts[i] !== k * STEP);
  if (wrong >= 0 && ts.length === want.length) failures.push(`${at} row ${wrong} is at ${ts[wrong]} flicks, not step ${want[wrong]}'s ${want[wrong]! * STEP}`);
  const off = want.findIndex((k, i) => vs[i] === undefined || heights[k] === undefined || Math.abs(vs[i]! - heights[k]!) > 1e-4);
  if (off >= 0 && vs.length === want.length) failures.push(`${at} row ${off} holds ${vs[off]}, not the ball's height after step ${want[off]}, ${heights[want[off]!]}`);
  return failures;
}
export function seriesJudgeFailsItsPlants(): void {
  const heights = Array.from({ length: 721 }, (_, k) => RADIUS + Math.max(0, Math.sin(k / 40)));
  const rows = (t: number, sample: number, keep: number | null): { ts: number[]; vs: number[] } => {
    const ks: number[] = [];
    for (let k = sample; k <= Math.floor(t / STEP); k += sample) if (keep === null || k * STEP > t - keep) ks.push(k);
    return { ts: ks.map((k) => k * STEP), vs: ks.map((k) => heights[k]!) };
  };
  const t = 602 * STEP;
  const all = rows(t, 4, null);
  const kept = rows(t, 4, secs(2));
  if (all.ts.length !== 150 || kept.ts.length !== 60 || rows(secs(1), 4, null).ts.length !== 30) throw new JudgeDefect('the fixture: 30 rows a second, 150 in 5 s and 60 in the last 2 s');
  mustPass(seriesFailures(t, all.ts, all.vs, heights, 4, null, 'all'), 'a row every 4 steps');
  mustPass(seriesFailures(t, kept.ts, kept.vs, heights, 4, secs(2), 'kept'), 'the last 2 s of rows');
  mustFail(seriesFailures(t, all.ts, all.vs, heights, 4, secs(2), 'unkept'), 'holds 150 rows, not 60', 'a series that keeps every row');
  const each = rows(t, 2, null);
  mustFail(seriesFailures(t, each.ts, each.vs, heights, 4, null, 'frames'), 'holds 301 rows, not 150', 'a row every display frame');
  mustFail(seriesFailures(t, all.ts, all.vs.map(() => RADIUS), heights, 4, null, 'flat'), 'not the ball\'s height', 'rows that hold the resting height');
  mustFail(seriesFailures(t, all.ts.map((x) => x + STEP), all.vs, heights, 4, null, 'shifted'), 'flicks, not step', 'rows a step late');
  mustFail(seriesFailures(t, null, null, heights, 4, null, 'none'), 'can\'t be read', 'no rows');
}

export const REPLAY = { before: secs(2), after: secs(0.5), rate: [1, 4] as [number, number] } as const;
export function childTime(t: number, occurrences: readonly number[], ends: readonly number[], r: { before: number; after: number; rate: readonly [number, number] } = REPLAY): number {
  let free = -Infinity;
  let child = t;
  for (const tc of [...new Set(occurrences)].sort((a, b) => a - b)) {
    if (tc < free || tc > t) continue;
    const full = tc + Math.ceil(((r.before + r.after) * r.rate[1]) / r.rate[0]);
    const cut = ends.filter((e) => e > tc && e < full).sort((a, b) => a - b)[0];
    const end = cut ?? full;
    free = end;
    child = t < end ? tc - r.before + Math.floor(((t - tc) * r.rate[0]) / r.rate[1]) : t;
  }
  return child;
}
export interface Posed { t: number; pos: V3 | null }
export function replayFailures(shown: readonly Posed[], plain: (child: number) => V3 | null, occurrences: readonly number[], ends: readonly number[], what: string): string[] {
  const failures: string[] = [];
  let replayed = 0;
  for (const s of shown) {
    const child = childTime(s.t, occurrences, ends);
    const want = plain(child);
    if (child !== s.t) replayed += 1;
    if (!s.pos || !want) { failures.push(`${what}: at ${inSeconds(s.t)} the ball's place can't be read`); continue; }
    if (off(s.pos, want) > 1e-5) failures.push(`${what}: at ${inSeconds(s.t)} the lab shows the ball at ${fmt(s.pos)}, not ${fmt(want)}, its place at ${child === s.t ? 'parent time' : `child time ${inSeconds(child)}`}`);
  }
  if (replayed === 0) failures.push(`${what}: no frame read lies inside a replay`);
  return failures;
}
export function replayJudgeFailsItsPlants(): void {
  const tc = 414 * STEP;
  if (childTime(tc + secs(4), [tc], []) !== tc - secs(1) || childTime(tc + secs(10), [tc], []) !== tc + secs(10) || childTime(tc - 1, [tc], []) !== tc - 1) throw new JudgeDefect('the fixture: child time is tc − 2 s + (t − tc) ÷ 4 until tc + 10 s');
  if (childTime(secs(8.5), [tc], [secs(8)]) !== secs(8.5) || childTime(secs(7.9), [tc], [secs(8)]) === secs(7.9)) throw new JudgeDefect('the fixture: an entry at 8 s ends the replay there');
  const place = (t: number): V3 => [t / FLICKS, Math.sin(t / FLICKS), 0];
  const times = [secs(2), tc - 1, tc, secs(5), tc + secs(4), secs(8), secs(8.5), tc + secs(10) - 1, tc + secs(10), secs(15)];
  const lab = (child: (t: number) => number): Posed[] => times.map((t) => ({ t, pos: place(child(t)) }));
  mustPass(replayFailures(lab((t) => childTime(t, [tc], [])), place, [tc], [], 'clean'), 'a quarter-speed replay of 2.5 s');
  mustPass(replayFailures(lab((t) => childTime(t, [tc], [secs(8)])), place, [tc], [secs(8)], 'ended'), 'a replay a press ends');
  mustFail(replayFailures(lab((t) => t), place, [tc], [], 'none'), 'child time', 'a lab that never replays');
  mustFail(replayFailures(lab((t) => childTime(t, [tc], [], { ...REPLAY, rate: [1, 1] })), place, [tc], [], 'fast'), 'child time', 'a replay at full speed');
  mustFail(replayFailures(lab((t) => childTime(t, [tc], [])), place, [tc], [secs(8)], 'deaf'), 'parent time', 'a replay a press doesn\'t end');
  mustFail(replayFailures(lab((t) => childTime(t, [tc], [], { ...REPLAY, before: secs(1) })), place, [tc], [], 'short'), 'child time', 'a replay from 1 s before');
}

export function fireStepFailures(launches: readonly Kept[], logicSteps: readonly number[], logicHz: number, from: string, what: string): string[] {
  const failures: string[] = [];
  const h = FLICKS / logicHz;
  const mine = launches.filter((k) => k.from === from);
  if (mine.length !== logicSteps.length) failures.push(`${what}: ${mine.length} launches come ${from}, not ${logicSteps.length}: ${keptText(launches)}`);
  logicSteps.forEach((k, i) => {
    const want = firstStepAtOrAfter(k * h);
    const got = mine[i];
    if (got && got.step !== want) failures.push(`${what}: launch ${i + 1} is at physics step ${got.step}, not ${want}, the first at or after logic step ${k} (${inSeconds(k * h)})`);
  });
  return failures;
}
export function countFailures(counts: readonly (number | null)[], landings: readonly Landing[], logicHz: number, name: string, what: string): string[] {
  const failures: string[] = [];
  const h = FLICKS / logicHz;
  if (landings.length === 0) failures.push(`${what}: the world holds no landing to count`);
  landings.forEach((l, i) => {
    const k = firstStepAtOrAfter(l.t, h);
    const [before, at] = [counts[k - 1], counts[k]];
    if (before !== i || at !== i + 1) failures.push(`${what}: ${name} reads ${before ?? 'nothing'} after logic step ${k - 1} and ${at ?? 'nothing'} after step ${k}, not ${i} and ${i + 1}: landing ${i + 1}'s physics step ends at ${inSeconds(l.t)}, and step ${k} is the first logic step after it`);
  });
  const last = counts[counts.length - 1];
  if (landings.length > 0 && last !== landings.length) failures.push(`${what}: ${name} ends at ${last ?? 'nothing'}, not ${landings.length}`);
  return failures;
}
export function logicJudgesFailTheirPlants(): void {
  const landings: Landing[] = [{ t: 416 * STEP, x: 10.19 }, { t: 933 * STEP, x: 8.83 }];
  const countsBy = (rise: (l: Landing) => number): number[] => Array.from({ length: 600 }, (_, k) => landings.filter((l) => rise(l) <= k).length);
  const due = (l: Landing): number => firstStepAtOrAfter(l.t, FLICKS / 60);
  mustPass(countFailures(countsBy(due), landings, 60, 'count', 'clean'), 'a count that rises at the first logic step after each landing');
  mustFail(countFailures(countsBy((l) => due(l) + 1), landings, 60, 'count', 'late'), 'count reads 0 after logic step 207 and 0 after step 208', 'a count one logic step late');
  mustFail(countFailures(countsBy((l) => Math.floor(l.t / (FLICKS / 60))), landings, 60, 'count', 'early'), 'after logic step 466', 'a count at the logic step before an odd landing');
  mustFail(countFailures(countsBy(() => 1e9), landings, 60, 'count', 'never'), 'ends at 0', 'a count that never rises');
  mustFail(countFailures([], [], 60, 'count', 'empty'), 'no landing', 'a world with no landing');
  const launch = (step: number, from = 'logic:referee'): Kept => ({ step, kind: 'launch', target: 'ball', input: 'kick', from, data: {} });
  mustPass(fireStepFailures([launch(242), launch(720)], [121, 360], 60, 'logic:referee', 'clean'), 'launches at the steps that share their logic steps\' times');
  mustFail(fireStepFailures([launch(244), launch(720)], [121, 360], 60, 'logic:referee', 'late'), 'not 242', 'a launch one logic step late');
  mustFail(fireStepFailures([launch(242)], [121, 360], 60, 'logic:referee', 'one'), '1 launches', 'a missing launch');
  mustPass(fireStepFailures([launch(291)], [121], 50, 'logic:referee', 'clean 50 Hz'), 'the first physics step at or after a 50 Hz logic step');
  mustFail(fireStepFailures([launch(290)], [121], 50, 'logic:referee', 'floor'), 'not 291', 'the physics step before the logic step');
}

export interface Voice { spawn: string; occurrence: number; start: number; job: string | null; output: string | null }
export interface Hit { index: number; t: number; tag: string | null; point: V3 }
export const hitsOf = (rows: readonly Row[], stepFlicks: number = STEP): Hit[] =>
  rows.flatMap((r, index) => (r.kind === 'hit' ? [{ index, t: r.step * stepFlicks, tag: r.tags[0] ?? null, point: r.point ?? [0, 0, 0] as V3 }] : []));
export function voiceFailures(voices: readonly Voice[], hits: readonly Hit[], action: string, what: string): string[] {
  const failures: string[] = [];
  if (hits.length === 0) failures.push(`${what}: the world holds no hit`);
  if (voices.length !== hits.length) failures.push(`${what}: ${hits.length} contacts start ${voices.length} voices`);
  for (const h of hits) {
    const name = `${what}: contact ${h.index} (${h.tag ?? 'no tag'}, at ${inSeconds(h.t)})`;
    const v = voices.find((x) => x.occurrence === h.index);
    if (!v) { failures.push(`${name} starts no voice`); continue; }
    if (v.start !== h.t) failures.push(`${name}: its voice starts at ${v.start} flicks, not its occurrence's ${h.t}`);
    if (v.job !== `foley.${h.tag}.${action}`) failures.push(`${name} plays ${v.job ?? 'no job'}, not foley.${h.tag}.${action}, the ${action} of its contact material's tag`);
  }
  return failures;
}
export function onsetFailures(left: ArrayLike<number>, right: ArrayLike<number>, first: number, starts: readonly number[], quiet: number, what: string): string[] {
  const failures: string[] = [];
  const loud = (i: number): boolean => Math.abs(left[i] ?? 0) > quiet || Math.abs(right[i] ?? 0) > quiet;
  starts.forEach((t, n) => {
    const s = sampleAt(t) - first;
    if (s < 1 || s >= left.length) { failures.push(`${what}: voice ${n}'s sample ${s + first} is outside the mix`); return; }
    if (!loud(s)) failures.push(`${what}: voice ${n} is silent on sample ${s + first}, the sample of its occurrence's flick (${inSeconds(t)})`);
    if (loud(s - 1)) failures.push(`${what}: voice ${n} already sounds on sample ${s + first - 1}, before the sample of its occurrence's flick`);
  });
  if (starts.length === 0) failures.push(`${what}: no voice to hear`);
  return failures;
}
export function soundJudgesFailTheirPlants(): void {
  const hits: Hit[] = [{ index: 0, t: 23 * STEP, tag: 'metal', point: [1, 0, 0] }, { index: 1, t: 29 * STEP + 7_000, tag: 'paper', point: [0, 0, 1] }];
  const voices = hits.map((h): Voice => ({ spawn: 'knock', occurrence: h.index, start: h.t, job: `foley.${h.tag}.hit`, output: 'l2r1' }));
  mustPass(voiceFailures(voices, hits, 'hit', 'clean'), 'a voice a contact, each in its tag\'s material');
  mustFail(voiceFailures(voices.map((v) => ({ ...v, job: 'foley.paper.hit' })), hits, 'hit', 'first'), 'contact 0 (metal', 'paper on every contact');
  mustFail(voiceFailures(voices.map((v) => ({ ...v, start: v.start + FRAME })), hits, 'hit', 'late'), 'not its occurrence\'s', 'voices a frame late');
  mustFail(voiceFailures(voices.slice(0, 1), hits, 'hit', 'one'), '2 contacts start 1 voices', 'a missing voice');
  mustFail(voiceFailures([], [], 'hit', 'none'), 'no hit', 'a world with no hit');
  const mix = (shift: number): Float32Array => { const x = new Float32Array(20_000); for (const h of hits) x.fill(0.25, sampleAt(h.t) + shift, sampleAt(h.t) + shift + 512); return x; };
  const starts = hits.map((h) => h.t);
  mustPass(onsetFailures(mix(0), mix(0), 0, starts, 1e-6, 'clean'), 'onsets on their samples');
  mustFail(onsetFailures(mix(1), mix(1), 0, starts, 1e-6, 'late'), 'is silent on sample', 'onsets a sample late');
  mustFail(onsetFailures(mix(-1), mix(-1), 0, starts, 1e-6, 'early'), 'already sounds', 'onsets a sample early');
  mustFail(onsetFailures(mix(-(sampleAt(hits[1]!.t) % 128)), mix(-(sampleAt(hits[1]!.t) % 128)), 0, [hits[1]!.t], 1e-6, 'block'), 'already sounds', 'an onset moved to its block\'s start');
}

export const equalPower = (azimuthDeg: number): { left: number; right: number } => {
  const pan = (azimuthDeg + 90) / 180;
  return { left: Math.cos(0.5 * Math.PI * pan), right: Math.sin(0.5 * Math.PI * pan) };
};
export const inverseGain = (distance: number, ref = 1, rolloff = 1, max = 10_000): number => ref / (ref + rolloff * (Math.min(distance, max) - ref));
export const toDb = (gain: number): number => 20 * Math.log10(gain);
export function energy(x: ArrayLike<number>, from: number, to: number): number {
  let s = 0;
  for (let i = Math.max(0, from); i < Math.min(x.length, to); i++) s += x[i]! * x[i]!;
  return s;
}
export function peak(x: ArrayLike<number>, from: number, to: number): number {
  let m = 0;
  for (let i = Math.max(0, from); i < Math.min(x.length, to); i++) m = Math.max(m, Math.abs(x[i]!));
  return m;
}

export const SPRING = { mass: 1, k: 400, x0: 0.1, joules: 2.0, hz: 10 / Math.PI, relative: 0.01 } as const;
export const springEnergy = (s: State): number => 0.5 * SPRING.mass * dot(s.linear, s.linear) + 0.5 * SPRING.k * dot(s.pos, s.pos);
export function firstPast(values: readonly number[], equals: number, within: number, from = 0): number | null {
  for (let k = from; k < values.length; k++) if (!(Math.abs(values[k]! - equals) <= within)) return k;
  return null;
}
export function heldFailures(values: readonly number[], equals: number, within: number, unit: string, from: number, what: string): string[] {
  if (values.length - from < 2) return [`${what}: the bake holds no step to read`];
  const k = firstPast(values, equals, within, from);
  return k === null ? [] : [`${what}: at step ${k} the terms sum to ${values[k]} ${unit}, past ${equals} ${unit} by more than ${within} ${unit}`];
}
const numbersIn = (v: JsonValue | undefined): number[] =>
  typeof v === 'number' ? [v] : Array.isArray(v) ? v.flatMap(numbersIn) : v !== null && typeof v === 'object' ? Object.values(v).flatMap(numbersIn) : [];
const stringsIn = (v: JsonValue | undefined): string[] =>
  typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(stringsIn) : v !== null && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => (k === 'what' || k === 'fix' ? [] : stringsIn(x))) : [];
export const namesWord = (issue: JsonObject, word: string): boolean =>
  stringsIn(issue).some((s) => s === word || new RegExp(`(^|[^A-Za-z0-9_])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^A-Za-z0-9_])`).test(s));
export function balanceIssueFailures(issues: readonly JsonObject[], name: string, step: number, sum: number, equals: number, what: string): string[] {
  const mine = issues.filter((i) => i['code'] === 'lab.balance' && i['severity'] === 'error');
  if (mine.length === 0) return [`${what}: no error issue lab.balance is raised: ${JSON.stringify(issues).slice(0, 600)}`];
  const failures: string[] = [];
  const hit = mine.find((i) => namesWord(i, name));
  if (!hit) return [`${what}: no lab.balance issue names the balance ${name}: ${JSON.stringify(mine).slice(0, 600)}`];
  const numbers = numbersIn(hit);
  const field = (k: string): JsonValue | undefined => (k in hit ? hit[k] : (hit['actual'] as JsonObject | null)?.[k]);
  if (field('step') !== step) failures.push(`${what}: the lab.balance issue names step ${JSON.stringify(field('step') ?? null)}, not ${step}, the first step past the balance's within`);
  const near = (x: number): boolean => numbers.some((n) => Math.abs(n - x) <= 1e-3 * Math.max(1e-3, Math.abs(x)));
  if (!near(sum)) failures.push(`${what}: the lab.balance issue doesn't hold the terms' sum at that step, ${sum}`);
  if (!near(equals)) failures.push(`${what}: the lab.balance issue doesn't hold the value the balance equals, ${equals}`);
  return failures;
}
export function balanceJudgesFailTheirPlants(): void {
  const good = Array.from({ length: 1201 }, (_, k) => 2 + 0.015 * Math.sin(k / 9));
  const drift = Array.from({ length: 151 }, (_, k) => 2 + 0.003 * k);
  mustPass(heldFailures(good, 2, 0.02, 'J', 0, 'clean'), 'an energy that stays within 1%');
  mustFail(heldFailures(drift, 2, 0.02, 'J', 0, 'drift'), 'at step 7', 'an energy that drifts past 1% at step 7');
  mustFail(heldFailures([2], 2, 0.02, 'J', 0, 'empty'), 'no step to read', 'a bake with no step');
  if (firstPast(drift, 2, 0.02) !== 7) throw new JudgeDefect('the fixture: the planted drift passes 1% at step 7');
  const issue: JsonObject = { code: 'lab.balance', severity: 'error', ids: ['lab'], path: 'worlds/lab/balance/0', actual: { balance: 'energy', step: 7, sum: drift[7]!, equals: 2 } };
  mustPass(balanceIssueFailures([issue], 'energy', 7, drift[7]!, 2, 'clean'), 'an issue naming the balance, the step and both values');
  mustFail(balanceIssueFailures([{ ...issue, actual: { balance: 'energy', step: 8, sum: drift[8]!, equals: 2 } }], 'energy', 7, drift[7]!, 2, 'late'), 'not 7', 'an issue naming a later step');
  mustFail(balanceIssueFailures([{ ...issue, actual: { balance: 'momentum', step: 7, sum: drift[7]!, equals: 2 } }], 'energy', 7, drift[7]!, 2, 'other'), 'names the balance energy', 'an issue naming another balance');
  mustFail(balanceIssueFailures([{ ...issue, actual: { balance: 'energy', step: 7, equals: 2 } }], 'energy', 7, drift[7]!, 2, 'valueless'), 'the terms\' sum', 'an issue with one value');
  mustFail(balanceIssueFailures([{ ...issue, code: 'out_of_range' }], 'energy', 7, drift[7]!, 2, 'code'), 'no error issue lab.balance', 'an issue of another code');
}
