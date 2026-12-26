import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const FIT = fileURLToPath(new URL('../fit/tool/fit.mjs', import.meta.url));
const BLOCK = readFileSync(new URL('../game/fixtures/block.glb', import.meta.url));
const SECOND = 705_600_000;
const SPEED = 'bodies/block/velocity/linear/0';

const world = {
  kind: 'physics.world@1', dimensions: 3, step_rate: 60, substeps: 4, gravity: [0, -9.81, 0], seed: 1, mode: 'dynamic', span: SECOND,
  backend: { name: 'rapier3d', version: '=0.36.1' }, capacity: { bodies: 1, shapes: 1, joints: 0, contacts: 8, particles: 0 },
  contact_materials: { hard: { friction: 0, restitution: 0, density: 1000 } },
  shapes: { block: { kind: 'convex', from: { asset: createHash('sha256').update(BLOCK).digest('hex') } } },
  bodies: { block: { kind: 'dynamic', shapes: [{ shape: 'block', contact_material: 'hard' }], pose: { pos: [0, 0, 0] }, velocity: { linear: [2, 0, 0] } } },
  outputs: { block: { from: 'block', read: 'position' } },
};
const params = {
  params: [{ path: SPEED, min: 1, max: 10 }],
  targets: [{ probe: { output: { path: 'outputs/block/0', at: SECOND / 2 } }, value: 3, tolerance: 0.001 }],
  bakes: 24, seed: 1,
};

function fitted(files: Buffer[]) {
  const inputs = { world: Buffer.from(JSON.stringify(world)).toString('base64'), files: files.map((file) => file.toString('base64')) };
  return JSON.parse(execFileSync(process.execPath, [FIT], { input: JSON.stringify({ params, inputs }), encoding: 'utf8' }));
}

it('a fit finds the speed of a body shaped by a stored mesh, and refuses the world by name without the file', () => {
  const answer = fitted([BLOCK]);
  expect(answer.refused).toBeUndefined();
  const fit = JSON.parse(Buffer.from(answer.outputs.fit, 'base64').toString('utf8'));
  expect({ stop: fit.stop, path: fit.patch[0].path }).toEqual({ stop: 'met', path: SPEED });
  expect(fit.patch[0].value).toBeCloseTo(6, 2);
  expect(fitted([]).refused).toContain(world.shapes.block.from.asset);
});
