import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { deliver, drawingWorld, enlarged, job } from '../../2373/pixel/helpers.ts';
import { SHIFT, creature, painted, type Image } from './fixtures.ts';
import { AC, REPO, TIMEOUT, drawingArgs, flat, png, sha256, storedFrame } from './helpers.ts';

const SHOTS = join(REPO, 'docs', 'evidence', '2423');
const TASTE = join(REPO, 'tests', 'acceptance', '2423', 'flat', 'TASTE.json');
const CRITERION = '#2423.1cadbf17';
const NAMES = ['flat-beside-reduced-8x.png', 'flat-beside-outlined-8x.png'] as const;
const GAP = 16;
const PROMPT = 'flat shapes in a few tones, no outline: a round creature with an antenna, standing';
const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

function beside(left: Image, right: Image): Image {
  const [width, height] = [left.width + GAP + right.width, Math.max(left.height, right.height)];
  const rgba = new Uint8Array(width * height * 4);
  const place = (img: Image, x0: number, y0: number): void => {
    for (let y = 0; y < img.height; y++) rgba.set(img.rgba.subarray(y * img.width * 4, (y + 1) * img.width * 4), ((y0 + y) * width + x0) * 4);
  };
  place(left, 0, (height - left.height) >> 1);
  place(right, left.width + GAP, (height - right.height) >> 1);
  return { width, height, rgba };
}

describe(`${AC[7]} the check run's pictures of the recorded flat result beside its reduced frames, and the one taste call on them`, () => {
  it(`${AC[7]} the check run takes the recorded flat result and its reduced frame at 8 times its size, without and with outline: 0, from the job's own output, and the recorded call on exactly those pictures says the frame looks right; with none the run is INCONCLUSIVE, never PASS`, async () => {
    const recorded = painted(creature(), 16, SHIFT, 2423);
    const w = await drawingWorld();
    deliver(w, { [PROMPT]: png(recorded) });
    const plain = storedFrame(w, await job(w, drawingArgs(PROMPT, [64, 64], flat(16))), 'the flat drawing without an outline');
    const lined = storedFrame(w, await job(w, drawingArgs(PROMPT, [64, 64], flat(16, { outline: 0 }))), 'the flat drawing with outline: 0');
    const failures = [...plain.failures, ...lined.failures];
    expect(failures, failures.join('\n')).toEqual([]);

    const files: Record<(typeof NAMES)[number], Buffer> = {
      'flat-beside-reduced-8x.png': png(beside(recorded, enlarged(plain.frame!, 8))),
      'flat-beside-outlined-8x.png': png(beside(recorded, enlarged(lined.frame!, 8))),
    };
    mkdirSync(SHOTS, { recursive: true });
    const hashes = Object.fromEntries(NAMES.map((n) => { writeFileSync(join(SHOTS, n), files[n]); return [n, sha256(files[n])]; }));
    const listed = NAMES.map((n) => `  docs/evidence/2423/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[7]}: the check run's pictures:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in tests/acceptance/2423/flat/TASTE.json (README: The taste call)`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, unknown>;
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([2423, CRITERION]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recordedOn = (call['screenshots'] ?? {}) as Record<string, unknown>;
    const other = NAMES.filter((n) => recordedOn[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other pictures: ${other.join(', ')} differ from this run's; this run's are written for a new call`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says the reduced frame doesn't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
  }, TIMEOUT);
});
