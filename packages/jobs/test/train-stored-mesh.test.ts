import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

type Answer = { ok: boolean; ran: { gained: number }[] };
const TOOL = fileURLToPath(new URL('../train/tool/logic.mjs', import.meta.url));
const { caller, compiled } = await import(TOOL) as { caller: (module: WebAssembly.Module) => (asked: object) => Answer; compiled: () => WebAssembly.Module };

const BLOCK = readFileSync(new URL('../game/fixtures/block.glb', import.meta.url));
const HOW_HIGH_THE_CAR_IS = Buffer.from('AGFzbQEAAAABBQFgAX4AAwMCAAAFBAEBAQEGDQJ/AEEAC38AQYCAAgsHLwUGbWVtb3J5AgAIcmVhZHNfYXQDAAl3cml0ZXNfYXQDAQRpbml0AAAEc3RlcAABChwCAgALFwBBgIACQQE2AgBBiIACQQgrAwA5AwAL', 'base64');
const sha = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

const PLAY = {
  values: { height: 'watch.height' },
  actions: { wait: { control: 'pad', action: 'wait', args: 'none' } },
  legal: { rows: 'watch.rows', count: 'watch.count' },
};

const wheel = (x: number, z: number, steers: boolean) => (
  { at: [x, 0.1, z], radius: 0.3, suspension: { rest: 0.3, travel: 0.2, hz: 4 }, grip: 1, steers, drives: !steers }
);

function heightsOfACarThatSettles(chassis: object, offset: number[]): number {
  const document = {
    seed: 1,
    controls: { pad: { kind: 'actions', class: 'document', label: 'Pad', role: 'application', actions: { wait: { keys: ['KeyW'] } }, contexts: { yard: ['wait'] } } },
    items: {
      watch: { kind: 'logic@1', params: {
        program: sha(HOW_HIGH_THE_CAR_IS), step_rate: 60, reads: ['yard.car.pos', 'pad'],
        writes: { count: { type: 'i32' }, height: { type: 'f64' }, rows: { type: 'i32', count: 3 } },
      } },
    },
    worlds: {
      yard: {
        kind: 'physics.world@1', dimensions: 3, step_rate: 120, gravity: [0, -9.81, 0], backend: { name: 'rapier3d', version: '=0.36.1' },
        capacity: { bodies: 2, shapes: 2, joints: 0, contacts: 16, particles: 0 },
        contact_materials: { steel: { density: 1000 } },
        shapes: { chassis, floor: { kind: 'box', half: [5, 0.5, 5] } },
        bodies: {
          car: {
            kind: 'vehicle', mass: 400, shapes: [{ shape: 'chassis', contact_material: 'steel', offset: { pos: offset } }], pose: { pos: [0, 1, 0] },
            vehicle: { steer_max: 30, wheels: { fl: wheel(0.4, 0.4, true), fr: wheel(-0.4, 0.4, true), rl: wheel(0.4, -0.4, false), rr: wheel(-0.4, -0.4, false) } },
          },
          floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'steel' }], pose: { pos: [0, -0.5, 0] } },
        },
        outputs: { place: { from: 'car', read: 'pos' } },
      },
    },
  };
  const assets = Object.fromEntries([BLOCK, HOW_HIGH_THE_CAR_IS].map((bytes) => [sha(bytes), bytes.toString('base64')]));
  const ask = caller(compiled());
  const opened = ask({ call: 'open', piece: JSON.stringify({ document, assets }), play: PLAY, reward: 'height', steps: 90, seed: 1 });
  expect(opened.ok, JSON.stringify(opened)).toBe(true);
  const episodes = ask({ call: 'episodes', q: [], epsilon: 1, episodes: [0], cap: 90 });
  expect(episodes.ok, JSON.stringify(episodes)).toBe(true);
  return episodes.ran[0]!.gained / 90;
}

it('a car shaped by a stored mesh settles in training as one shaped by a box does', () => {
  const box = heightsOfACarThatSettles({ kind: 'box', half: [0.5, 0.5, 0.5] }, [0, 0.5, 0]);
  const block = heightsOfACarThatSettles({ kind: 'convex', from: { asset: sha(BLOCK) } }, [0, 0, 0]);
  expect(box).toBeGreaterThan(0.2);
  expect(box).toBeLessThan(0.95);
  expect(block).toBeCloseTo(box, 4);
});
