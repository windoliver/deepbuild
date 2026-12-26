import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { encodeApng } from '../419/helpers.ts';
import { ARM_FPS, ARM_TIMES, raisingArm } from './arm.ts';
import { FOOT, RECT, aoDoc, rectDoc, stripesDoc } from './fixtures.ts';
import {
  AC, REPO, TIMEOUT, expectLight, finalImage, frameAt, framesOf, inconclusive, look, orthoDown, requireMetal, runWithRays, sha256, useDir, useGpu,
  writeJson, type JsonObject, type JsonValue,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '475');
const TASTE = join(REPO, 'tests', 'acceptance', '475', 'TASTE.json');
const SIZE: [number, number] = [960, 640];
const STILLS = ['rect-penumbra.png', 'ao-foot.png', 'arm-shadow.png', 'discard-stripes.png'];
const RECORDING = 'arm-raise.apng';
const NAMES = [...STILLS, RECORDING];

describe(`${AC[11]} the screenshots, the recording and the one taste call on them`, () => {
  it(`${AC[11]} the run writes the rect light's penumbra, the occlusion at the box foot, the arm's shadow, the discard plate's stripes and the arm raising from the renderer's own output, and the recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const rect = writeJson(out, 'rect-shot', rectDoc(RECT.heights.high, orthoDown([0, 0, 0], 1.5, 1), SIZE));
    const ao = writeJson(out, 'ao-shot', aoDoc(orthoDown([0.4, 0, 0], 3.6, 3), SIZE));
    const plates = stripesDoc(out, false, orthoDown([0, 0, 0], 1.8, 0.5), SIZE);
    const arm = raisingArm(out, SIZE);
    const still = { call: 'view3d', size: SIZE, frames: 1, capture: [0], targets: ['final'], receipt: true, class: 'export' };
    const calls: JsonObject[] = [
      { ...still, doc: rect, look: RECT.look },
      { ...still, doc: ao, look: FOOT.look },
      { ...still, doc: plates.doc, assets: plates.assets, look: look({ exportSamples: 16 }) },
      { call: 'view3d', size: SIZE, doc: arm.doc, assets: arm.assets, look: look({ exportSamples: 16 }), class: 'export', fps: ARM_FPS, from: 0, frames: ARM_TIMES, capture: 'every', targets: ['final'], receipt: true },
    ];
    const replies = runWithRays(gpu(), out, calls);
    const what = ['the rect light', 'the box foot', 'the discard plate', 'the raising arm'];
    replies.forEach((r, k) => expectLight(r, 'rays', what[k]!));
    const png = (k: number, n: number): Buffer => finalImage(out, frameAt(framesOf(replies[k]!, what[k]!), n, what[k]!), `${what[k]} at frame ${n}`).png;
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    const keep = (name: string, bytes: Buffer): void => { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); };
    keep('rect-penumbra.png', png(0, 0));
    keep('ao-foot.png', png(1, 0));
    keep('arm-shadow.png', png(3, ARM_TIMES / 2));
    keep('discard-stripes.png', png(2, 0));
    keep(RECORDING, encodeApng(Array.from({ length: ARM_TIMES }, (_, n) => finalImage(out, frameAt(framesOf(replies[3]!, 'the raising arm'), n, 'the raising arm'), `the raising arm at frame ${n}`).image), ARM_FPS));
    const listed = NAMES.map((n) => `  docs/evidence/475/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[11]}: written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/475/TASTE.json`);
    const c = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(475);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#475.796c19c5');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (c['screenshots'] ?? {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the four screenshots and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right`);
  }, TIMEOUT);
});
