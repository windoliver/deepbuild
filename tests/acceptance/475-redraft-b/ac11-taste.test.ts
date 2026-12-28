import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { encodeApng } from '../419/helpers.ts';
import { ARM_FPS, ARM_TIMES, raisingArm } from '../475/arm.ts';
import { RECT, aoDoc, rectDoc } from '../475/fixtures.ts';
import {
  AC, REPO, TIMEOUT, expectLight, finalImage, frameAt, framesOf, inconclusive, isObject, look, orthoDown, requireMetal, runWithRays, sha256, useDir,
  useGpu, writeJson, type JsonObject, type JsonValue,
} from '../475/helpers.ts';
import { stripedPlates } from './scenes.ts';

const gpu = useGpu();
const dir = useDir();
const EVIDENCE = join(REPO, 'docs', 'evidence', '475-redraft-b');
const TASTE = join(REPO, 'tests', 'acceptance', '475-redraft-b', 'TASTE.json');
const CRITERION = '#475.796c19c5';
const SIZE: [number, number] = [960, 640];
const SAMPLES = 64;
const NAMES = ['rect-penumbra.png', 'ao-foot.png', 'arm-shadow.png', 'discard-stripes.png', 'arm-raise.apng'] as const;
type Name = typeof NAMES[number];

function drawEvidence(): Record<Name, Buffer> {
  const out = dir();
  const plate = stripedPlates(out, false, { target: [0, 0, 0], width: 1.8, size: SIZE });
  const arm = raisingArm(out, SIZE);
  const still = (doc: string, lookOf: JsonObject, assets: Record<string, string> = {}): JsonObject =>
    ({ call: 'view3d', doc, assets, look: lookOf, size: SIZE, class: 'export', frames: 1, capture: [0], targets: ['final'], receipt: true });
  const [rect, foot, stripes, raise] = runWithRays(gpu(), out, [
    still(writeJson(out, 'rect-penumbra', rectDoc(RECT.heights.high, orthoDown([0, 0, 0], 1.5, 1), SIZE)), look({ exportSamples: SAMPLES })),
    still(writeJson(out, 'ao-foot', aoDoc(orthoDown([0, 0, 0], 3, 3), SIZE)), look({ exportSamples: SAMPLES, ao: true })),
    still(plate.doc, look({ exportSamples: SAMPLES }), plate.assets),
    { call: 'view3d', doc: arm.doc, assets: arm.assets, look: look({ exportSamples: SAMPLES }), size: SIZE, class: 'export', fps: ARM_FPS, from: 0, frames: ARM_TIMES, capture: 'every', targets: ['final'], receipt: true },
  ]);
  const drawn: [string, JsonObject][] = [['the rect light over the box', rect!], ['the box foot', foot!], ['the discard plate', stripes!], ['the arm raising', raise!]];
  for (const [what, reply] of drawn) expectLight(reply, 'rays', what);
  const frame = (what: string, reply: JsonObject, n: number) => finalImage(out, frameAt(framesOf(reply, what), n, what), `${what} at frame ${n}`);
  return {
    'rect-penumbra.png': frame('the rect light over the box', rect!, 0).png,
    'ao-foot.png': frame('the box foot', foot!, 0).png,
    'arm-shadow.png': frame('the arm raising', raise!, ARM_TIMES / 2).png,
    'discard-stripes.png': frame('the discard plate', stripes!, 0).png,
    'arm-raise.apng': encodeApng(Array.from({ length: ARM_TIMES }, (_, n) => frame('the arm raising', raise!, n).image), ARM_FPS),
  };
}

describe(`${AC[11]} the screenshots, the recording and the one taste call on them`, () => {
  it(`${AC[11]} the run writes the rect light's penumbra, the occlusion at the box foot, the arm's shadow, the discard plate's stripes and the arm raising from the renderer's own output, and only a recorded looks_right call on exactly those pictures passes; without one the run is INCONCLUSIVE`, () => {
    requireMetal();
    const evidence = drawEvidence();
    mkdirSync(EVIDENCE, { recursive: true });
    const hashes = Object.fromEntries(NAMES.map((n) => { writeFileSync(join(EVIDENCE, n), evidence[n]); return [n, sha256(evidence[n])]; })) as Record<Name, string>;
    const listed = NAMES.map((n) => `  docs/evidence/475-redraft-b/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[11]}: written from this run's final targets:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show these to the owner and record the answer in tests/acceptance/475-redraft-b/TASTE.json\n${listed}`);
    const record = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue;
    expect(isObject(record), 'TASTE.json holds one object').toBe(true);
    const call = record as JsonObject;
    expect(call['issue'], 'TASTE.json: issue').toBe(475);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(CRITERION);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when it was made').toBe(true);
    const shots = isObject(call['screenshots']) ? call['screenshots'] : {};
    const other = NAMES.filter((n) => shots[n] !== hashes[n]);
    if (other.length > 0) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(shots[n])}, drawn ${hashes[n]}`).join('; ')}`);
    expect(call['verdict'], `the taste call by ${String(call['who'])} at ${String(call['when'])} on these pictures`).toBe('looks_right');
  }, TIMEOUT);
});
