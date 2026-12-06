import { describe, it } from 'vitest';
import { CRITERIA, GROUND, TIMEOUT, ask, auditCall, auditOf, doc, none, prebuild, world, type AuditFailure, type JsonObject } from './helpers.ts';

prebuild();
const ID = CRITERIA[4];
const STEPS = 480;
const LAUNCH_STEP = 60;
const RATE = 120;

const lab = (bodies: JsonObject, extra: JsonObject = {}): JsonObject => world({
  seed: 132,
  capacity: { bodies: 4, shapes: 4, joints: 4, contacts: 64, particles: 0 },
  contact_materials: { ground: { friction: 0.8, restitution: 0 }, crate: { friction: 0.6, restitution: 0, density: 500 }, ice: { friction: 0.05, restitution: 0, density: 500 }, bob: { friction: 0.5, restitution: 0, density: 1000 } },
  shapes: { plane: { kind: 'plane', normal: [0, 1, 0] }, crate: { kind: 'box', half: [0.25, 0.25, 0.25] }, bob: { kind: 'sphere', radius: 0.1 } },
  bodies: { ground: GROUND, ...bodies },
  ...extra,
});
const box = (y: number, material = 'crate', extra: JsonObject = {}): JsonObject => ({ kind: 'dynamic', shapes: [{ shape: 'crate', contact_material: material }], pose: { pos: [0, y, 0] }, ...extra });
const rotor = (torque: number): JsonObject => lab(
  { bob: { kind: 'dynamic', shapes: [{ shape: 'bob', contact_material: 'bob' }], pose: { pos: [0, 1, 0] }, mass: 1, velocity: { linear: [8, 0, 0], angular: [0, 0, 8 * 180 / Math.PI] } } },
  { joints: { pivot: { kind: 'hinge', a: 'world', b: 'bob', frame_a: { anchor: [0, 2, 0], axis: [0, 0, 1] }, frame_b: { anchor: [0, 1, 0], axis: [0, 0, 1] }, motor: { mode: 'velocity', target: 2000, max_torque: torque, hz: 10, damping_ratio: 1 } } } },
);
const launched = (linear: number[]): { world: JsonObject; track: JsonObject[] } => ({
  world: lab({ box: box(0.25) }, { inputs: { kick: { kind: 'launch', targets: ['box'] } } }),
  track: [{ step: LAUNCH_STEP, kind: 'launch', target: 'box', data: { linear } }],
});
const SETTLE = { settle: { by: 1 } };

interface Case { name: string; world: JsonObject; track?: JsonObject[]; settings?: JsonObject; judge: (f: AuditFailure[]) => string[] }
const named = (f: AuditFailure, rule: string, ids: string[], steps: number[]): string[] => {
  const out: string[] = [];
  if (f.step === null || !steps.includes(f.step)) out.push(`the ${rule} failure names step ${String(f.step)}, not ${steps.join(' or ')}`);
  if (!ids.some((id) => f.ids.includes(id))) out.push(`the ${rule} failure names ${f.ids.join(', ') || 'no ID'}, not ${ids.join(' or ')}`);
  if (f.fix.trim() === '') out.push(`the ${rule} failure names no fix`);
  return out;
};
const one = (rule: string, ids: string[], steps: number[], extra: (f: AuditFailure) => boolean = () => true) => (fs: AuditFailure[]): string[] => {
  const f = fs.find((x) => x.rule === rule && extra(x));
  return f ? named(f, rule, ids, steps) : [`no ${rule} failure among ${JSON.stringify(fs.map((x) => x.raw)).slice(0, 600)}`];
};

const PLANTED: Case[] = [
  { name: 'box_still_sliding', world: lab({ box: box(0.25, 'ice', { velocity: { linear: [3, 0, 0] } }) }), settings: SETTLE, judge: one('settle', ['box'], [RATE]) },
  { name: 'motor_adds_energy', world: rotor(0.1), judge: one('energy', ['bob', 'pivot'], Array.from({ length: STEPS + 1 }, (_, k) => k)) },
  { name: 'launch_to_nan', ...launched([1e39, 0, 0]), judge: one('faults', ['box'], [LAUNCH_STEP + 1, LAUNCH_STEP + 2], (f) => f.raw['fault'] === 'nan') },
  { name: 'box_pressed_into_floor', world: lab({ box: box(0.23) }), judge: (fs) => [...one('penetration', ['box'], [0, 1])(fs), ...one('penetration', ['ground'], [0, 1])(fs)] },
];
const CLEAN: Case[] = [
  { name: 'box_at_rest', world: lab({ box: box(0.25) }), settings: SETTLE, judge: () => [] },
  { name: 'motor_within_gain', world: rotor(0.025), judge: () => [] },
  { name: 'launch_finite', ...launched([3, 0, 0]), judge: () => [] },
  { name: 'box_on_floor', world: lab({ box: box(0.25) }), judge: () => [] },
];
const audited = (cases: Case[]): ReturnType<typeof auditOf>[] =>
  ask(cases.map((c) => auditCall(doc(c.world), STEPS, c.settings ?? {}, c.track ?? []))).map((r, i) => auditOf(r, cases[i]!.name));

describe(`${ID} physics.audit fails four planted worlds, naming the step, the IDs and a fix, and passes their clean twins`, () => {
  it(`${ID} a box still above 0.05 m/s at its settle time, a motor adding 2% of its pendulum's energy a second, a launch that makes a velocity NaN and a box pressed 0.02 m into the floor each fail, each failure naming its step, its IDs and a fix`, () => {
    const audits = audited(PLANTED);
    const failures = audits.flatMap((a, i) => {
      const c = PLANTED[i]!;
      return a.verdict === 'FAIL' ? c.judge(a.failures).map((x) => `${c.name}: ${x}`) : [`${c.name}: the verdict is ${a.verdict}, not FAIL`];
    });
    none(failures, 'each planted world fails the audit as the criterion names');
  }, TIMEOUT);

  it(`${ID} the clean twins, a box at rest, a motor adding 0.5% a second, a 3 m/s launch and a box resting on the floor, pass at the audit's defaults`, () => {
    const audits = audited(CLEAN);
    none(audits.flatMap((a, i) => (a.verdict === 'PASS' && a.failures.length === 0 ? [] : [`${CLEAN[i]!.name}: ${a.verdict} ${JSON.stringify(a.failures.map((f) => f.raw)).slice(0, 500)}`])), 'every clean twin passes');
  }, TIMEOUT);
});
