import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, REPO, TIMEOUT, finalOf, frameAt, framesOf, inconclusive, isObject, look, requireMetal, runWithRays, samplesDrawn, sha256, shown, useDir, useGpu, writeJson,
  type JsonObject, type JsonValue,
} from './helpers.ts';
import { TASTE_CAMERA, TASTE_SIZE, streetDoc } from './street.ts';

const gpu = useGpu();
const dir = useDir();
const EVIDENCE = join(REPO, 'docs', 'evidence', '248');
const TASTE = join(REPO, 'tests', 'acceptance', '248', 'TASTE.json');
const SHOTS = ['street-canonical.png', 'street-reference.png'] as const;
type Shot = (typeof SHOTS)[number];

function drawShots(): Record<Shot, Buffer> {
  const out = dir();
  const doc = writeJson(out, 'street-shot', streetDoc('street-shot', TASTE_CAMERA, TASTE_SIZE, { range: 4 }));
  const call = { call: 'view3d', doc, look: look(), size: TASTE_SIZE, class: 'render_back', frames: 1, capture: [0], targets: ['final'], receipt: true };
  const [one, reference] = runWithRays(gpu(), out, [call, { ...call, samples: 4096 }]);
  const oneFrame = frameAt(framesOf(one!, 'the canonical frame'), 0, 'the canonical frame');
  const referenceFrame = frameAt(framesOf(reference!, 'the reference'), 0, 'the reference');
  expect(samplesDrawn(oneFrame, 'the canonical frame'), 'the canonical frame draws one sample per pixel').toBe(1);
  expect(samplesDrawn(referenceFrame, 'the reference'), 'the reference draws 4,096 samples per pixel').toBe(4096);
  return {
    'street-canonical.png': finalOf(out, oneFrame, 'the canonical frame').png,
    'street-reference.png': finalOf(out, referenceFrame, 'the reference').png,
  };
}

function recordedCall(drawn: Record<Shot, string>, listing: string): JsonObject {
  if (!existsSync(TASTE)) inconclusive(`no taste call is recorded on this run's pictures; show them to the owner:\n${listing}\nand record the call in tests/acceptance/248/TASTE.json`);
  const record = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue;
  expect(isObject(record), `TASTE.json holds one object: ${shown(record)}`).toBe(true);
  const call = record as JsonObject;
  expect(call['issue'], 'TASTE.json: issue').toBe(248);
  expect(call['criterion'], 'TASTE.json: criterion').toBe('#248.ba353073');
  expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
  expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
  expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when it was made').toBe(true);
  const screenshots = isObject(call['screenshots']) ? call['screenshots'] : {};
  const other = SHOTS.filter((name) => screenshots[name] !== drawn[name]);
  if (other.length > 0) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((name) => `${name} recorded ${shown(screenshots[name])}, drawn ${drawn[name]}`).join('; ')}`);
  return call;
}

describe(`${AC[5]} the street's canonical frame beside its reference, and one taste call on them`, () => {
  it(`${AC[5]} the run writes the street of 512 lamps as a canonical frame at one sample per pixel and as its 4,096-sample reference from the renderer's own output, and passes only on a recorded looks_right call on exactly those pictures`, () => {
    requireMetal();
    const shots = drawShots();
    mkdirSync(EVIDENCE, { recursive: true });
    const drawn = {} as Record<Shot, string>;
    for (const name of SHOTS) {
      writeFileSync(join(EVIDENCE, name), shots[name]);
      drawn[name] = sha256(shots[name]);
    }
    const listing = SHOTS.map((name) => `  docs/evidence/248/${name}  ${drawn[name]}`).join('\n');
    console.log(`${AC[5]}: drawn by this run:\n${listing}`);
    const call = recordedCall(drawn, listing);
    expect(call['verdict'], `the taste call by ${String(call['who'])} at ${String(call['when'])} on these pictures`).toBe('looks_right');
  }, TIMEOUT);
});
