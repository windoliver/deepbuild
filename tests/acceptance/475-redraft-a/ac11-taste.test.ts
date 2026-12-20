import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { encodeApng } from '../419/helpers.ts';
import { ARM_FPS, ARM_TIMES, raisingArm } from '../475/arm.ts';
import { FOOT, RECT, aoDoc, rectDoc } from '../475/fixtures.ts';
import {
  AC, REPO, TIMEOUT, expectLight, finalImage, frameAt, framesOf, inconclusive, isObject, look, orthoDown, requireMetal, runWithRays, sha256, shown, useDir,
  useGpu, writeJson, type JsonObject, type JsonValue,
} from '../475/helpers.ts';
import { PLATE, stripedPlateDoc } from './fixtures.ts';

const gpu = useGpu();
const dir = useDir();
const EVIDENCE = join(REPO, 'docs', 'evidence', '475-redraft-a');
const TASTE = join(REPO, 'tests', 'acceptance', '475-redraft-a', 'TASTE.json');
const SIZE: [number, number] = [960, 640];
const ARM_STILL_FRAME = ARM_TIMES / 2;
const perspective = (position: number[], target: number[], fov: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.1, far: 50 } });
const FOOT_CAMERA = perspective([0.3, -2.6, 2.2], [0.3, 0, 0.25], 50);
const ARM_CAMERA = perspective([3.2, 1.8, 4.6], [0, 1.1, 0], 40);
const SHOTS = ['rect-penumbra.png', 'ao-foot.png', 'arm-shadow.png', 'discard-stripes.png', 'arm-raise.apng'] as const;
type Shot = (typeof SHOTS)[number];

function drawShots(): Record<Shot, Buffer> {
  const out = dir();
  const still = (doc: string, size: [number, number], lookOf: JsonObject, assets: Record<string, string> = {}): JsonObject =>
    ({ call: 'view3d', doc, assets, look: lookOf, size, class: 'export', frames: 1, capture: [0], targets: ['final'], receipt: true });
  const plate = stripedPlateDoc(out, false);
  const arm = raisingArm(out, SIZE, { cam: ARM_CAMERA });
  const [rect, foot, stripes, raise] = runWithRays(gpu(), out, [
    still(writeJson(out, 'rect-shot', rectDoc(RECT.heights.high, orthoDown([0, 0, 0], 1.2, 1), SIZE)), SIZE, RECT.look),
    still(writeJson(out, 'ao-shot', aoDoc(FOOT_CAMERA, SIZE)), SIZE, FOOT.look),
    still(plate.doc, PLATE.view.size, look({ exportSamples: 16 }), plate.assets),
    { call: 'view3d', doc: arm.doc, assets: arm.assets, look: look({ exportSamples: 16 }), size: SIZE, class: 'export', fps: ARM_FPS, from: 0, frames: ARM_TIMES, capture: 'every', targets: ['final'], receipt: true },
  ]);
  expectLight(rect!, 'rays', 'the rect light over the box');
  expectLight(foot!, 'rays', 'the box foot');
  expectLight(stripes!, 'rays', 'the discard plate');
  expectLight(raise!, 'rays', 'the arm raising');
  const finalOf = (reply: JsonObject, n: number, what: string) => finalImage(out, frameAt(framesOf(reply, what), n, what), `${what} at frame ${n}`);
  return {
    'rect-penumbra.png': finalOf(rect!, 0, 'the rect light over the box').png,
    'ao-foot.png': finalOf(foot!, 0, 'the box foot').png,
    'arm-shadow.png': finalOf(raise!, ARM_STILL_FRAME, 'the arm raising').png,
    'discard-stripes.png': finalOf(stripes!, 0, 'the discard plate').png,
    'arm-raise.apng': encodeApng(Array.from({ length: ARM_TIMES }, (_, n) => finalOf(raise!, n, 'the arm raising').image), ARM_FPS),
  };
}

function recordedCall(drawn: Record<Shot, string>, listing: string): JsonObject {
  if (!existsSync(TASTE)) inconclusive(`no taste call is recorded on this run's pictures; show them to the owner:\n${listing}\nand record the call in tests/acceptance/475-redraft-a/TASTE.json`);
  const record = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue;
  expect(isObject(record), `TASTE.json holds one object: ${shown(record)}`).toBe(true);
  const call = record as JsonObject;
  expect(call['issue'], 'TASTE.json: issue').toBe(475);
  expect(call['criterion'], 'TASTE.json: criterion').toBe('#475.796c19c5');
  expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
  expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
  expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when it was made').toBe(true);
  const screenshots = isObject(call['screenshots']) ? call['screenshots'] : {};
  const other = SHOTS.filter((name) => screenshots[name] !== drawn[name]);
  if (other.length > 0) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((name) => `${name} recorded ${shown(screenshots[name])}, drawn ${drawn[name]}`).join('; ')}`);
  return call;
}

describe(`${AC[11]} the screenshots, the recording and one taste call on them`, () => {
  it(`${AC[11]} the run writes the rect light's penumbra, the occlusion at the box foot, the arm's shadow, the discard plate's stripes and the arm raising from the renderer's own output with rays on, and passes only on a recorded looks_right call on exactly those pictures`, () => {
    requireMetal();
    const shots = drawShots();
    mkdirSync(EVIDENCE, { recursive: true });
    const drawn = {} as Record<Shot, string>;
    for (const name of SHOTS) {
      writeFileSync(join(EVIDENCE, name), shots[name]);
      drawn[name] = sha256(shots[name]);
    }
    const listing = SHOTS.map((name) => `  docs/evidence/475-redraft-a/${name}  ${drawn[name]}`).join('\n');
    console.log(`${AC[11]}: drawn by this run:\n${listing}`);
    const call = recordedCall(drawn, listing);
    expect(call['verdict'], `the taste call by ${String(call['who'])} at ${String(call['when'])} on these pictures`).toBe('looks_right');
  }, TIMEOUT);
});
