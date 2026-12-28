import { describe, it } from 'vitest';
import {
  AC, type GpuPlanted, PLAIN_LOOK, type Pinhole, type V3, add, cameraOf, dot, failsNaming, linearOf, matte, none, only, rayAt, requireMetal, runGpu, scale,
  sessionDoc, unit, useDir, useGpu, view3dCall, writeJson,
} from '../448/helpers.ts';
import { sphereOfRadius } from './helpers.ts';

const ID = AC[9];
const bin = useGpu();
const dir = useDir();
const RADIUS = 1;
const SIZE: [number, number] = [400, 400];
const VIEWS = {
  up: { cam: { position: [0, 4, 1.2], target: [0, 0, 0], fov: 40, size: SIZE } as Pinhole, normal: [0, 1, 0] as V3 },
  horizontal: { cam: { position: [0, 0, 4], target: [0, 0, 0], fov: 40, size: SIZE } as Pinhole, normal: [0, 0, 1] as V3 },
  down: { cam: { position: [0, -4, 1.2], target: [0, 0, 0], fov: 40, size: SIZE } as Pinhole, normal: [0, -1, 0] as V3 },
};

function hitNormal(cam: Pinhole, x: number, y: number): V3 | null {
  const d = rayAt(cam, x + 0.5, y + 0.5); const o = cam.position;
  const b = dot(o, d); const c = dot(o, o) - RADIUS * RADIUS; const disc = b * b - c;
  if (disc <= 0) return null;
  return unit(add(o, scale(d, -b - Math.sqrt(disc))));
}

function ambientFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const names = Object.keys(VIEWS) as (keyof typeof VIEWS)[];
  const replies = runGpu(bin(), out, names.map((name) => view3dCall({
    doc: writeJson(out, name, sessionDoc(`ambient-${name}`, SIZE, {
      cam: cameraOf(VIEWS[name].cam),
      sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [1, 1, 1], ambient_low: [0, 0, 0] } },
      white: matte(1), ball: sphereOfRadius(RADIUS, [0, 0, 0], { material: 'white' }),
    })),
    look: PLAIN_LOOK, size: SIZE, targets: ['linear'],
  })), planted);
  const failures: string[] = [];
  names.forEach((name, i) => {
    const { cam, normal } = VIEWS[name];
    const img = linearOf(out, only(replies[i]!, `the sphere seen for ${name}`), SIZE, `the sphere seen for ${name}`);
    let count = 0;
    for (let y = 1; y < SIZE[1] - 1; y++) for (let x = 1; x < SIZE[0] - 1; x++) {
      const n = hitNormal(cam, x, y);
      if (!n || dot(n, normal) < Math.cos((2 * Math.PI) / 180)) continue;
      count++;
      const e = Math.PI * img.at(x, y, 1);
      const want = (Math.PI * (1 + n[1])) / 2;
      if (!(Math.abs(e - want) <= 0.01 * Math.PI)) { failures.push(`the normal ${name} at pixel (${x}, ${y}): irradiance ${e.toFixed(4)}, not ${want.toFixed(4)} within 1% of π`); return; }
    }
    if (count < 10) failures.push(`the normal ${name}: only ${count} pixels of the sphere face within 2° of it`);
  });
  return failures;
}

describe(`${ID} the sky's ambient follows the normal of a sphere sized by its diameter`, () => {
  it(`${ID} ambient_top white and ambient_low black give a white diffuse sphere of size 2 (radius 1) π, π ÷ 2 and 0 within 1% of π at normals up, horizontal and down`, () => {
    requireMetal();
    none(ambientFailures(), 'the ambient by the normal');
  }, 3_600_000);

  it(`${ID} an ambient that ignores the normal reads π ÷ 2 at the top and fails`, () => {
    requireMetal();
    failsNaming(ambientFailures('ambient_ignores_normal'), ['the normal up'], '--planted ambient_ignores_normal');
  }, 3_600_000);
});
