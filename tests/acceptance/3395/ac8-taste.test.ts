import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, TIMEOUT, decodePng, encodeApng, framesOf, inconclusive, sessionDoc, sha256, useDir, useGpu, type JsonObject, type JsonValue, type Size } from '../1634/helpers.ts';
import { fence, leaf } from '../3257/chains.ts';
import { cutout, onReferenceMac, square, writeMap } from '../3257/helpers.ts';
import { AC, FRAME, MOVE, draw, everyFrame, lookAt, metresAt, moveDoc, onlyFrame, useBase, viewCall } from './helpers.ts';

const bin = useGpu();
const base = useBase();
const dir = useDir();
const SHOTS = join(REPO, 'target', 'acceptance', '3395');
const TASTE = join(REPO, 'tests', 'acceptance', '3395', 'TASTE.json');
const SIZES = [128, 110, 90, 45, 28];
const PICTURE: Size = [512, 160];
const SHOTS_OF = ['fence', 'leaf', 'move'] as const;
const NAMES = SHOTS_OF.flatMap((c) => [`${c}-before.png`, `${c}-after.png`]);

function cardsDoc(id: string, sha: string): JsonObject {
  let left = 16;
  const cards = Object.fromEntries(SIZES.map((px) => {
    const centre = left + px / 2; left += px + 16;
    return [`card_${px}`, square('mat', ((centre - PICTURE[0] / 2) * metresAt(px)) / 256, -metresAt(px))];
  }));
  const sky: JsonObject = { kind: 'sky@1', params: { top: [0.3, 0.4, 0.55, 1], low: [0.3, 0.4, 0.55, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
  return sessionDoc(id, PICTURE, 'work_product', { cam: lookAt({ position: [0, 0, 0], target: [0, 0, -1] }), sky, mat: cutout(sha), ...cards });
}

function shots(b: string, when: 'before' | 'after'): Map<string, Buffer> {
  const out = dir();
  const maps = { fence: writeMap(out, 'fence-map', fence()), leaf: writeMap(out, 'leaf-map', leaf()) };
  const replies = draw(b, out, [
    viewCall(out, `fence-${when}`, cardsDoc('fence-cards', maps.fence.sha), [maps.fence], ['final']),
    viewCall(out, `leaf-${when}`, cardsDoc('leaf-cards', maps.leaf.sha), [maps.leaf], ['final']),
    viewCall(out, `move-${when}`, moveDoc('fence-move', maps.fence.sha), [maps.fence], ['final'], { fps: MOVE.fps, frames: MOVE.frames, capture: everyFrame() }),
  ]);
  const move = framesOf(out, replies[2]!, FRAME, `the move in, ${when}`);
  expect(move.map((f) => f.frame), `the move in, ${when}: every frame captured`).toEqual(everyFrame());
  return new Map([
    [`fence-${when}.png`, onlyFrame(out, replies[0]!, PICTURE, `the fence cards, ${when}`).final!],
    [`leaf-${when}.png`, onlyFrame(out, replies[1]!, PICTURE, `the leaf cards, ${when}`).final!],
    [`move-${when}.png`, encodeApng(move.map((f) => decodePng(f.final!)), MOVE.fps)],
  ]);
}

describe(`${AC[8]} the pictures and the one taste call on them`, () => {
  it(`${AC[8]} the run draws the fence and the leaf card at 128, 110, 90, 45 and 28 px and the two-second move in, before and after, and the recorded call on exactly those says they look right`, () => {
    onReferenceMac();
    const pictures = new Map([...shots(base(), 'before'), ...shots(bin(), 'after')]);
    mkdirSync(SHOTS, { recursive: true });
    for (const [name, png] of pictures) writeFileSync(join(SHOTS, name), png);
    const hashes = Object.fromEntries([...pictures].map(([n, png]) => [n, sha256(png)]));
    const listed = NAMES.map((n) => `  ${join('target', 'acceptance', '3395', n)}  ${hashes[n]}`).join('\n');
    console.log(`${AC[8]}: pictures from the two runs' final targets:\n${listed}`);
    expect(SHOTS_OF.filter((c) => hashes[`${c}-before.png`] === hashes[`${c}-after.png`]), 'the pictures this checkout draws exactly as the merge base does').toEqual([]);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner the pictures\n${listed}\nand record the answer in tests/acceptance/3395/TASTE.json (README: The taste call)`);
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof call === 'object' && call !== null && !Array.isArray(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(3395);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#3395.93515142');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (c['screenshots'] ?? {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the six pictures').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the owner's taste call (${String(c['who'])}, ${String(c['when'])}) says the pictures don't look right`);
  }, TIMEOUT);
});
