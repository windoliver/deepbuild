import { describe, it } from 'vitest';
import { TIMEOUT, binOf, box, none, rayBytes, rng, sphere, useBuilds, useTemp, world, type JsonObject, type LogicItem, type Vec3 } from '../213/helpers.ts';
import { CRITERIA, STONE, askInStep, oneWorldScene } from './helpers.ts';

const ID = CRITERIA[1];
useBuilds(['show']);
const temp = useTemp();

const TARGETS = 'targets';
const REACH = 10;
type Quat = [number, number, number, number];
const SHAPES: { name: string; shape: JsonObject; inside: (p: Vec3) => boolean }[] = [
  { name: 'ball', shape: sphere(1), inside: (p) => Math.hypot(...p) < 1 },
  { name: 'cube', shape: box([1, 1, 1]), inside: (p) => Math.abs(p[0]) < 1 && Math.abs(p[1]) < 1 && Math.abs(p[2]) < 1 },
  { name: 'tall', shape: box([1, 1, 0.5]), inside: (p) => Math.abs(p[0]) < 1 && Math.abs(p[1]) < 1 && Math.abs(p[2]) < 0.5 },
  { name: 'slim', shape: box([0.5, 1, 0.5]), inside: (p) => Math.abs(p[0]) < 0.5 && Math.abs(p[1]) < 1 && Math.abs(p[2]) < 0.5 },
];
const ROTATIONS = 25;
const PER_BODY = 40;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const unit = (a: Vec3): Vec3 => scale(a, 1 / Math.hypot(...a));
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function unrotate(q: Quat, v: Vec3): Vec3 {
  const u: Vec3 = [-q[0], -q[1], -q[2]];
  const t = scale(cross(u, v), 2);
  return add(add(v, scale(t, q[3])), cross(u, t));
}

interface Body { id: string; centre: Vec3; rot: Quat; inside: (p: Vec3) => boolean }
interface Shot { body: Body; from: Vec3; dir: Vec3 }
function layout(): { bodies: Body[]; shots: Shot[] } {
  const next = rng(42);
  const bodies: Body[] = [];
  SHAPES.forEach((s, si) => {
    for (let j = 0; j < ROTATIONS; j++) {
      const rot: Quat = next() < 0.01 ? [0, 0, 0, 1] : ((): Quat => { const q: Quat = [next(), next(), next(), next()]; const n = Math.hypot(...q); return [q[0] / n, q[1] / n, q[2] / n, q[3] / n]; })();
      bodies.push({ id: `${s.name}_${String(j).padStart(2, '0')}`, centre: [30 * j, 0, 30 * si], rot, inside: s.inside });
    }
  });
  const shots = bodies.flatMap((b) => Array.from({ length: PER_BODY }, () => {
    const u = unit([next(), next(), next()]);
    return { body: b, from: add(b.centre, scale(u, 5)), dir: scale(u, -1) };
  }));
  return { bodies, shots };
}
function targetsWorld(bodies: Body[]): JsonObject {
  return world({
    capacity: { bodies: 128, shapes: 128, joints: 0, contacts: 64, particles: 0 },
    contact_materials: STONE,
    shapes: Object.fromEntries(SHAPES.map((s) => [s.name, s.shape])),
    bodies: Object.fromEntries(bodies.map((b) => [b.id, { kind: 'static', shapes: [{ shape: b.id.split('_')[0]!, contact_material: 'stone' }], pose: { pos: b.centre, rot: b.rot } }])),
  });
}

describe(`${ID} (oracle: shape_ray_cast_points_to_surface) every seeded ray asked inside a step hits the surface of the turned shape it was aimed at`, () => {
  it(`${ID} 1,000 seeded rays at each of a ball, a cube and two boxes, each turned, asked through physics.query_sync@1 in step 1: each hit names the body aimed at, its point nudged 1 mm in along the normal is inside and 1 mm out outside, and the ray from there back to the origin hits nothing`, () => {
    const { bodies, shots } = layout();
    const bin = binOf('show');
    const ask = (requestsFor: (w: number) => Buffer[], what: string): ReturnType<typeof askInStep> => {
      const evidence = temp();
      const make = (logic: Record<string, LogicItem>): JsonObject => oneWorldScene(evidence, 'Turned targets', TARGETS, targetsWorld(bodies), logic);
      return askInStep(bin, evidence, make, TARGETS, requestsFor, what);
    };
    const first = ask((w) => shots.map((s) => rayBytes(w, -1, REACH, s.from, s.dir)), 'the turned targets');
    const fails: string[] = [];
    const back: { shot: number; from: Vec3; dir: Vec3 }[] = [];
    shots.forEach((s, i) => {
      const hit = first.hits[i]![0];
      const b = s.body;
      const what = `ray ${i} at ${b.id} from ${s.from.map((x) => x.toFixed(3)).join(', ')}`;
      if (!hit) { fails.push(`${what}: no hit`); return; }
      const want = first.handles.bodies[TARGETS]?.[b.id];
      if (hit.id !== want) fails.push(`${what}: its first hit names handle ${hit.id}, not ${b.id}'s ${String(want)}`);
      const p = add(s.from, scale(s.dir, hit.distance));
      const local = (q: Vec3): Vec3 => unrotate(b.rot, sub(q, b.centre));
      const out = add(p, scale(hit.normal, 0.001));
      if (!b.inside(local(add(p, scale(hit.normal, -0.001))))) fails.push(`${what}: the point at ${hit.distance} m nudged 1 mm in along the normal ${hit.normal.join(', ')} is not inside`);
      if (b.inside(local(out))) fails.push(`${what}: the point at ${hit.distance} m nudged 1 mm out along the normal ${hit.normal.join(', ')} is inside`);
      back.push({ shot: i, from: out, dir: unit(sub(s.from, out)) });
    });
    const second = ask((w) => back.map((r) => rayBytes(w, -1, REACH, r.from, r.dir)), 'the rays back from the nudged-out points');
    back.forEach((r, i) => {
      const n = second.hits[i]!.length;
      if (n > 0) fails.push(`the ray back from ray ${r.shot}'s nudged-out point toward its origin hits ${n} times, first at ${second.hits[i]![0]!.distance} m`);
    });
    none(fails, `${fails.length} readings over ${shots.length} rays`);
  }, TIMEOUT);
});
