import { describe, expect, it } from 'vitest';
import {
  AC, FIXTURES, G, RATE, TIMEOUT, bake, baked, fixture, hashesOf, none, physics, prebuild, sha256, show, withStore, type JsonObject, type Planted,
} from './helpers.ts';

prebuild(['release']);

const CHECKPOINT = 16;
const SEEK = 30;
const MERGE_BASE = {
  links: { last: '21fc0056fc28a151', all: '400c670fa6c0297f35c09d76c4b6d511f75a137b9160f62aabed95d60c379e17' },
  plain: { last: '4dcc657a44652651', all: 'c357dc1a5eee73b30fcdc15e6a80d87cac4a85392641d7a1f481ff575dd836bd' },
} as const;

function seekFailures(planted?: Planted): string[] {
  return FIXTURES.flatMap(({ name, steps }) => withStore((store) => {
    const world = { ...fixture(name).world, checkpoint: { every: CHECKPOINT } };
    const [played, sought] = physics([
      bake(world, steps, { store }),
      { call: 'seek', world, steps, store, frame_rate: `${RATE}/1`, to: SEEK, read: [] },
    ], planted);
    const play = hashesOf(baked(played, name));
    const seek = hashesOf(baked(sought, `the seek of ${name}`));
    if (sought!['from'] !== CHECKPOINT) return [`${name}: the seek restored step ${show(sought!['from'])}, not the checkpoint at step ${CHECKPOINT}`];
    if (seek.length !== SEEK - CHECKPOINT + 1) return [`${name}: the seek holds ${seek.length} step hashes, not steps ${CHECKPOINT} to ${SEEK}`];
    const at = seek.findIndex((h, i) => h !== play[CHECKPOINT + i]);
    return at < 0 ? [] : [`${name}: step ${CHECKPOINT + at} is the first that differs: the seek gives ${seek[at]}, play gives ${play[CHECKPOINT + at]}`];
  }));
}

const uncoupled = (parts: JsonObject): JsonObject => ({
  kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -G, 0], seed: 5917, mode: 'dynamic',
  capacity: { bodies: 8, shapes: 8, joints: 8, contacts: 64, particles: 0 },
  contact_materials: { m: { friction: 0.5, restitution: 0.2, density: 1000 } },
  ...parts,
});
const body = (shape: string, pos: number[], mass: number): JsonObject =>
  ({ kind: 'dynamic', shapes: [{ shape, contact_material: 'm' }], pose: { pos }, mass, sleep: false });
const onWorld = (kind: 'hinge' | 'slider', b: string, anchor: number[], axis: number[], extra: JsonObject = {}): JsonObject =>
  ({ kind, a: 'world', b, frame_a: { anchor, axis }, frame_b: { anchor: [0, 0, 0], axis }, ...extra });
const motor = { mode: 'velocity', target: 100_000, max_torque: 1 };

const uncoupledWorlds = (): Record<keyof typeof MERGE_BASE, JsonObject> => ({
  links: uncoupled({
    shapes: { disc: { kind: 'cylinder', half_height: 0.02, radius: 0.2 }, weight: { kind: 'sphere', radius: 0.05 } },
    bodies: { driver: body('disc', [-2, 2, 0], 2), driven: body('disc', [2, 2, 0], 4), heavy: body('weight', [-0.25, 1, 0], 2), light: body('weight', [0.25, 1, 0], 1) },
    joints: {
      first: onWorld('hinge', 'driver', [-2, 2, 0], [0, 1, 0], { articulated: true, motor }),
      second: onWorld('hinge', 'driven', [2, 2, 0], [0, 1, 0], { articulated: true }),
      heavy_rail: onWorld('slider', 'heavy', [-0.25, 1, 0], [0, 1, 0], { articulated: true }),
      light_rail: onWorld('slider', 'light', [0.25, 1, 0], [0, 1, 0], { articulated: true }),
    },
  }),
  plain: uncoupled({
    shapes: { disc: { kind: 'cylinder', half_height: 0.02, radius: 0.2 }, box: { kind: 'box', half: [0.1, 0.1, 0.1] }, floor: { kind: 'box', half: [5, 0.1, 5] } },
    bodies: { wheel: body('disc', [2, 2, 0], 2), crate: body('box', [0, 0.5, 0], 1), floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'm' }], pose: { pos: [0, -0.1, 0] } } },
    joints: { axle: onWorld('hinge', 'wheel', [2, 2, 0], [0, 1, 0], { motor }) },
  }),
});

describe(`${AC[4]} a seek equals play, and worlds with no coupling keep the merge base's step hashes`, () => {
  it(`${AC[4]} a seek to step 30 of each coupled fixture from its checkpoint at step 16 gives play's step hashes`, () => {
    none(seekFailures());
  }, TIMEOUT);

  it(`${AC[4]} articulated and separate joints with no gear, rack or pulley give the merge base's step hashes for 60 steps`, () => {
    none(Object.entries(uncoupledWorlds()).flatMap(([name, world]) => {
      const hashes = hashesOf(baked(physics([bake(world, 60)])[0], name));
      const got = { last: hashes.at(-1), all: sha256(hashes.join('\n')) };
      const want = MERGE_BASE[name as keyof typeof MERGE_BASE];
      return (['last', 'all'] as const).flatMap((k) => (got[k] === want[k] ? [] : [`${name}: ${k} is ${got[k]}, not the merge base's ${want[k]}`]));
    }));
  }, TIMEOUT);

  it(`${AC[4]} (planted: checkpoint_drops_couplings) a checkpoint that leaves the couplings out fails each coupled fixture's seek, naming the first step that differs`, () => {
    const failures = seekFailures('checkpoint_drops_couplings');
    for (const { name } of FIXTURES) expect(failures.some((f) => f.startsWith(`${name}: step `) && f.includes('is the first that differs')), `${name}: ${failures.join('\n')}`).toBe(true);
  }, TIMEOUT);
});
