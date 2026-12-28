import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { encodeApng } from '../161/helpers.ts';
import {
  AC, RATE, REPO, TIMEOUT, decodePng, encodePng, inconclusive, ranJump, sha256, shaOf, statusOf, still, stored, storedFrames, type Image, type Rgb,
} from './helpers.ts';

const SHOTS = join(REPO, 'target', 'evidence', '2430');
const TASTE = join(REPO, 'tests', 'acceptance', '2430', 'TASTE.json');
const CRITERION = '#2430.664e4eb9';
const LIGHT: Rgb = [242, 242, 238];
const DARK_GROUND: Rgb = [28, 30, 34];
const NAMES = ['still.png', 'request.png', 'flipbook-light.png', 'flipbook-dark.png'] as const;

function over(img: Image, ground: Rgb): Image {
  const rgba = new Uint8Array(img.rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    const a = img.rgba[i + 3]! / 255;
    for (let c = 0; c < 3; c++) rgba[i + c] = Math.round(img.rgba[i + c]! * a + ground[c]! * (1 - a));
    rgba[i + 3] = 255;
  }
  return { width: img.width, height: img.height, rgba };
}

function besideEachOther(a: Image, b: Image): Image {
  const width = a.width + b.width;
  const rgba = new Uint8Array(width * a.height * 4);
  for (let y = 0; y < a.height; y++) {
    rgba.set(a.rgba.subarray(y * a.width * 4, (y + 1) * a.width * 4), y * width * 4);
    rgba.set(b.rgba.subarray(y * b.width * 4, (y + 1) * b.width * 4), (y * width + a.width) * 4);
  }
  return { width, height: a.height, rgba };
}

describe(`${AC[7]} the check run's pictures of the jump, and the one taste call on them`, () => {
  it(`${AC[7]} the check run takes the still and the flipbook played over a light and a dark ground, and the request picture, from the job's own output, and the recorded call on exactly those pictures says the motion looks right; with none the run is INCONCLUSIVE, never PASS`, async () => {
    const { w, r } = await ranJump();
    expect(statusOf(r), `the jump clip is done: ${r.text.slice(0, 1200)}`).toBe('done');
    const problems: string[] = [];
    const { images } = storedFrames(w, r, 'the jump clip', problems);
    const request = stored(w, shaOf(r, 'request'));
    expect([problems, Boolean(request)], 'the stored frames and the request picture are in the evidence store').toEqual([[], true]);
    const s = still();
    const files: Record<(typeof NAMES)[number], Buffer> = {
      'still.png': (() => { const b = besideEachOther(over(s, LIGHT), over(s, DARK_GROUND)); return encodePng(b.width, b.height, b.rgba); })(),
      'request.png': (() => { const p = decodePng(request!); return encodePng(p.width, p.height, p.rgba); })(),
      'flipbook-light.png': encodeApng(images.map((f) => over(f, LIGHT)), RATE),
      'flipbook-dark.png': encodeApng(images.map((f) => over(f, DARK_GROUND)), RATE),
    };
    mkdirSync(SHOTS, { recursive: true });
    const hashes = Object.fromEntries(NAMES.map((n) => { writeFileSync(join(SHOTS, n), files[n]); return [n, sha256(files[n])]; }));
    const listed = NAMES.map((n) => `  target/evidence/2430/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[7]}: the check run's pictures:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in tests/acceptance/2430/TASTE.json (README: The taste call)`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, unknown>;
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([2430, CRITERION]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (call['screenshots'] ?? {}) as Record<string, unknown>;
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other pictures: ${other.join(', ')} differ from this run's; this run's are written for a new call`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says the motion doesn't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
  }, TIMEOUT);
});
