import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const SECOND = 705_600_000;
const TRIAL = fileURLToPath(new URL('../fit/tool/trial.mjs', import.meta.url));
const cube = (x: number) => ({ kind: 'dynamic', shapes: [{ shape: 'cube', contact_material: 'm' }], pose: { pos: [2 * x, 0, 0] } });
const PANE = {
  pieces: 'pane', contact_material: 'm', strength: { per_level: [1] }, at: { pos: [0, 5, 0] },
  fracture: { pieces: [{ name: 'a', hull: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]] }], bonds: [] },
};

async function blownFor1s(id: string, bodies: object, breakables: object = {}): Promise<number> {
  const world = {
    kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 1, span: 2 * SECOND, gravity: [0, 0, 0], mode: 'dynamic',
    capacity: { bodies: 11, shapes: 1, joints: 0, contacts: 0, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } }, shapes: { cube: { kind: 'box', half: [0.5, 0.5, 0.5] } },
    bodies, breakables, forces: { wind: { kind: { uniform: { accel: [0, 0, 3] } }, applies_to: [id] } }, outputs: { [id]: { from: id, read: 'position' } },
  };
  const trial = fork(TRIAL);
  trial.send({ world, paths: [], probes: [{ output: { path: `outputs/${id}/2`, at: SECOND } }] });
  trial.send({ at: [] });
  const [answer] = await once(trial, 'message') as [{ readings: [number] }];
  trial.kill();
  return answer.readings[0];
}

it('a trial feels the wind on a body beside a breakable and on the eleventh of its kind', async () => {
  const alone = await blownFor1s('shot', { shot: cube(0) });
  expect(alone).toBeGreaterThan(1);
  expect(await blownFor1s('shot', { shot: cube(0) }, { pane: PANE })).toBe(alone);
  expect(await blownFor1s('crate#10', Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`crate#${i}`, cube(i)])))).toBe(alone);
});
