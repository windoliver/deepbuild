import { describe, expect, it } from 'vitest';
import {
  AC, G, GEAR, PULLEYS, RACK, STRING_WITHIN, TIMEOUT, WITHIN, bake, baked, bodyOf, brokenRowFailures, coupledBy, fixture, fmt, jointCoordinates,
  kitRow, none, off, parabolaAcceleration, passingRowFailures, pathOf, physics, positionOf, prebuild, radians, radiusOf, roomier, same,
  settingFailures, type JsonObject, type Planted,
} from './helpers.ts';

prebuild(['release']);

const PULLEY_HEIGHT = 2;
const HANG = 1;
const APART = 0.5;
const LIGHT_MASS = 1;
const TORQUE = 1;
const DISC = { mass: 2, radius: 0.2 };
const DRIVEN = { mass: 4, radius: 0.4 };
const GEAR_RATIO = -0.5;
const BLOCK_MASS = 1;
const RACK_RATIO = 0.2;
const ENGINE_DAMPING = 0.1;
const discInertia = ({ mass, radius }: { mass: number; radius: number }): number => 0.5 * mass * radius * radius;
const pulleyAnswer = (heavy: number): number => ((heavy - LIGHT_MASS) * G) / (heavy + LIGHT_MASS);
const gearAnswer = (GEAR_RATIO * TORQUE) / (discInertia(DISC) + GEAR_RATIO ** 2 * discInertia(DRIVEN));
const rackAnswer = (RACK_RATIO * TORQUE) / (discInertia(DISC) + RACK_RATIO ** 2 * BLOCK_MASS);

const readsWithin = (got: number, want: number, what: string): string[] =>
  (Math.abs(off(got, want)) <= WITHIN ? [] : [`${what} reads ${fmt(got)}, ${fmt(off(got, want) * 100, 3)}% off ${fmt(want)}`]);

function weightsOf(world: JsonObject): { ids: string[]; masses: number[]; heavy: number } {
  const { first, second } = coupledBy(world, 'pulley');
  const masses = [first, second].map((j) => Number(bodyOf(world, j)['mass']));
  return { ids: [String(first['b']), String(second['b'])], masses, heavy: masses[0]! > masses[1]! ? 0 : 1 };
}

function pulleyWorldFailures(world: JsonObject, mass: number): string[] {
  const { joint, first, second } = coupledBy(world, 'pulley');
  const { masses, heavy } = weightsOf(world);
  const [a, b] = [first, second].map((j) => positionOf(bodyOf(world, j))) as [number[], number[]];
  return [
    ...settingFailures(world, [first, second]),
    ...[first, second].flatMap((j) => (j['kind'] === 'slider' ? [] : [`a coupled joint is a ${String(j['kind'])}, not a slider`])),
    ...same(joint['ratio'], 1, 'the pulley ratio'), ...same(masses[heavy], mass, "the heavy weight's mass"), ...same(masses[1 - heavy], LIGHT_MASS, "the light weight's mass"),
    ...same(a[1], PULLEY_HEIGHT - HANG, "the first weight's height"), ...same(b[1], PULLEY_HEIGHT - HANG, "the second weight's height"),
    ...same(Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!), APART, "the weights' distance apart"),
  ];
}

function pulleyMotion(world: JsonObject, steps: number, planted?: Planted): { falls: number; lightFalls: number; stretch: number } {
  const { ids, heavy } = weightsOf(world);
  const reply = baked(physics([bake(world, steps)], planted)[0], 'the pulley world');
  const paths = ids.map((id) => pathOf(reply, id, steps));
  const ground = paths.map((p) => [p[0]![0]!, PULLEY_HEIGHT, p[0]![2]!]);
  const lengths = paths[0]!.map((_, k) => paths.reduce((sum, p, i) => sum + Math.hypot(...p[k]!.map((x, d) => x - ground[i]![d]!)), 0));
  const falls = (i: number): number => -parabolaAcceleration(paths[i]!.map((p) => p[1]!));
  return { falls: falls(heavy), lightFalls: falls(1 - heavy), stretch: Math.max(...lengths.map((l) => Math.abs(l - lengths[0]!))) };
}

describe(`${AC[1]} a pulley couples two sliders exactly`, () => {
  it(`${AC[1]} at 2:1, 5:1 and 20:1 the kit row passes and the heavy weight falls at (m1 − m2) g ÷ (m1 + m2) within 0.1%, its string within 0.1 mm of its start`, () => {
    none(PULLEYS.flatMap(({ name, mass, steps, printed }) => {
      const f = fixture(name);
      const { falls, stretch } = pulleyMotion(f.world, steps);
      return [
        ...pulleyWorldFailures(f.world, mass), ...same(f.steps, steps, 'the steps it runs'), ...passingRowFailures(kitRow(name), printed),
        ...readsWithin(falls, pulleyAnswer(mass), "the heavy weight's acceleration"),
        ...(stretch <= STRING_WITHIN ? [] : [`the string is ${fmt(stretch * 1000, 4)} mm off its start`]),
      ].map((why) => `${name}: ${why}`);
    }));
  }, TIMEOUT);

  it(`${AC[1]} (planted: coupling_dropped) a wrapper that drops the coupling lets both weights fall freely and fails each pulley row, naming the joint`, () => {
    none(PULLEYS.flatMap(({ name, steps }) => {
      const { world } = fixture(name);
      const { falls, lightFalls } = pulleyMotion(world, steps, 'coupling_dropped');
      return [
        ...readsWithin(falls, G, 'the uncoupled heavy weight'), ...readsWithin(lightFalls, G, 'the uncoupled light weight'),
        ...brokenRowFailures(kitRow(name, 'coupling_dropped'), coupledBy(world, 'pulley').names),
      ].map((why) => `${name}: ${why}`);
    }));
  }, TIMEOUT);
});

const turns = (world: JsonObject, joint: string, planted?: Planted): number[] => radians(jointCoordinates(world, joint, GEAR.steps, planted));

function motorFailures(joint: JsonObject): string[] {
  const motor = (joint['motor'] ?? {}) as JsonObject;
  return [...(motor['mode'] === 'velocity' ? [] : [`the motor's mode is ${String(motor['mode'])}, not velocity`]), ...same(motor['max_torque'], TORQUE, "the motor's max_torque")];
}

function spareDisc(world: JsonObject): JsonObject {
  const { first } = coupledBy(world, 'gear');
  const next = roomier(world);
  const aside = (at: number[] | undefined): number[] => [at?.[0] ?? 0, at?.[1] ?? 0, (at?.[2] ?? 0) + 5];
  const body = structuredClone(bodyOf(world, first));
  body['pose'] = { ...(body['pose'] as JsonObject), pos: aside(positionOf(body)) };
  const frame = (first['frame_a'] ?? {}) as JsonObject;
  const motor = { mode: 'velocity', target: 100_000, max_torque: TORQUE };
  (next['bodies'] as JsonObject)['spare_disc'] = body;
  (next['joints'] as JsonObject)['spare'] = { ...structuredClone(first), b: 'spare_disc', motor, frame_a: { ...frame, anchor: aside(frame['anchor'] as number[] | undefined) } };
  return next;
}

describe(`${AC[2]} a gear couples two hinges exactly`, () => {
  it(`${AC[2]} the kit row passes and the second hinge turns at -0.5 × 1 ÷ (0.04 + 0.25 × 0.32) = -4.167 rad/s² within 0.1%`, () => {
    const f = fixture(GEAR.name);
    const { joint, of, first, second } = coupledBy(f.world, 'gear');
    none([
      ...settingFailures(f.world, [first, second]),
      ...[first, second].flatMap((j) => (j['kind'] === 'hinge' ? [] : [`a coupled joint is a ${String(j['kind'])}, not a hinge`])),
      ...same(joint['ratio'], GEAR_RATIO, 'the gear ratio'), ...motorFailures(first), ...same(f.steps, GEAR.steps, 'the steps it runs'),
      ...same(bodyOf(f.world, first)['mass'], DISC.mass, "the first disc's mass"), ...same(radiusOf(f.world, first), DISC.radius, "the first disc's radius"),
      ...same(bodyOf(f.world, second)['mass'], DRIVEN.mass, "the second disc's mass"), ...same(radiusOf(f.world, second), DRIVEN.radius, "the second disc's radius"),
      ...passingRowFailures(kitRow(GEAR.name), GEAR.printed),
      ...readsWithin(parabolaAcceleration(turns(f.world, of[1])), gearAnswer, "the second hinge's angular acceleration"),
    ]);
  }, TIMEOUT);

  it(`${AC[2]} a third hinge of the gear's articulation that no joint couples keeps the engine's 0.1 N·m·s/rad, turning (T ÷ c)(t − (1 − e^(−ct ÷ I)) I ÷ c) in 0.5 s within 1%`, () => {
    const rate = ENGINE_DAMPING / discInertia(DISC);
    const t = 0.5;
    const want = (TORQUE / ENGINE_DAMPING) * (t - (1 - Math.exp(-rate * t)) / rate);
    const got = Math.abs(turns(spareDisc(fixture(GEAR.name).world), 'spare').at(-1)!);
    expect(Math.abs(off(got, want)), `the uncoupled hinge turns ${fmt(got)} rad, where a damped one turns ${fmt(want)}`).toBeLessThanOrEqual(0.01);
  }, TIMEOUT);

  it(`${AC[2]} (planted: coupled_hinges_damped) a wrapper that leaves the engine's damping on the coupled hinges reads 22.7% under and fails the kit row, naming the joint`, () => {
    const { world } = fixture(GEAR.name);
    const { of, names } = coupledBy(world, 'gear');
    const under = -off(Math.abs(parabolaAcceleration(turns(world, of[1], 'coupled_hinges_damped'))), Math.abs(gearAnswer)) * 100;
    none([
      ...(Math.abs(under - 22.7) <= 0.1 ? [] : [`the damped second hinge reads ${fmt(under, 2)}% under, not 22.7%`]),
      ...brokenRowFailures(kitRow(GEAR.name, 'coupled_hinges_damped'), names),
    ]);
  }, TIMEOUT);
});

describe(`${AC[3]} a rack couples a hinge and a slider exactly`, () => {
  it(`${AC[3]} the kit row passes and the block slides at 0.2 × 1 ÷ (0.04 + 0.2² × 1) = 2.5 m/s² within 0.1%`, () => {
    const f = fixture(RACK.name);
    const { joint, of, first, second } = coupledBy(f.world, 'rack');
    none([
      ...settingFailures(f.world, [first, second]),
      ...(first['kind'] === 'hinge' && second['kind'] === 'slider' ? [] : [`the rack's of names a ${String(first['kind'])} and a ${String(second['kind'])}, not a hinge and a slider`]),
      ...same(joint['ratio'], RACK_RATIO, 'the rack ratio'), ...motorFailures(first), ...same(f.steps, RACK.steps, 'the steps it runs'),
      ...same(bodyOf(f.world, first)['mass'], DISC.mass, "the pinion's mass"), ...same(radiusOf(f.world, first), DISC.radius, "the pinion's radius"),
      ...same(bodyOf(f.world, second)['mass'], BLOCK_MASS, "the block's mass"),
      ...passingRowFailures(kitRow(RACK.name), RACK.printed),
      ...readsWithin(parabolaAcceleration(jointCoordinates(f.world, of[1], RACK.steps)), rackAnswer, "the block's acceleration"),
    ]);
  }, TIMEOUT);

  it(`${AC[3]} (planted: rack_opposite_sign) a wrapper that couples the rack with the opposite sign reads -2.5 m/s² and fails the kit row, naming the joint`, () => {
    const { world } = fixture(RACK.name);
    const { of, names } = coupledBy(world, 'rack');
    none([
      ...readsWithin(parabolaAcceleration(jointCoordinates(world, of[1], RACK.steps, 'rack_opposite_sign')), -rackAnswer, "the block's acceleration"),
      ...brokenRowFailures(kitRow(RACK.name, 'rack_opposite_sign'), names),
    ]);
  }, TIMEOUT);
});
