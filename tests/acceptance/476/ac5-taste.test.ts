import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FLOOR, HOUSE, TINT, floorDoc, houseDoc, tintDoc } from './fixtures.ts';
import {
  AC, AGENT, REPO, TIMEOUT, apngOf, expectLight, finalPng, frameAt, inconclusive, look, requireMetal, runWithRays, set, sha256, useDir, useGpu,
  view3d, type JsonValue,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '476');
const TASTE = join(REPO, 'tests', 'acceptance', '476', 'TASTE.json');
const STILLS = ['floor-lamp.png', 'tinted-floor.png', 'study-before.png', 'study-after.png'];
const RECORDING = 'lamp-move.apng';
const NAMES = [...STILLS, RECORDING];
const MOVE_FRAMES = 21;

describe(`${AC[5]} the screenshots, the recording and the one taste call on them`, () => {
  it(`${AC[5]} the run writes the floor reflecting the lamp at roughness 0.05, the tinted red floor, the study before and after the lamp moves and the lamp carried from the hall into the study from the renderer's own output, and the recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const shot = { class: 'export', frames: 1, capture: [0], targets: ['final'] };
    const [floor, tinted, study, move] = runWithRays(gpu(), out, [
      view3d(out, 'floor-shot', floorDoc(FLOOR.smooth, FLOOR.wide), FLOOR.wide.size, { ...shot, look: look({ tone: 'filmic', exposure: 0, export: 64 }) }),
      view3d(out, 'tinted-shot', tintDoc(TINT.wide), TINT.wide.size, { ...shot, look: look({ tone: 'filmic', exposure: 0, export: 64 }) }),
      view3d(out, 'study-shot', houseDoc({ cam: HOUSE.wide }), HOUSE.wide.size, {
        look: look({ tone: 'filmic', exposure: 2, live: 16 }), class: 'live', fps: 4, from: 0, frames: 3, capture: [1, 2], targets: ['final'],
        patches: [{ frame: 2, writer: AGENT, ops: [set('lamp', 'at/pos', HOUSE.study)] }],
      }),
      view3d(out, 'move-shot', houseDoc({ cam: HOUSE.wide, carried: true }), HOUSE.wide.size, {
        look: look({ tone: 'filmic', exposure: 2, export: 16 }), class: 'export', fps: HOUSE.fps, from: 0, frames: MOVE_FRAMES, capture: 'every', targets: ['final'],
      }),
    ]);
    for (const [r, what] of [[floor, 'the floor shot'], [tinted, 'the tinted floor shot'], [study, 'the study shots'], [move, 'the recording']] as const) expectLight(r!, 'rays', what);
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    const keep = (name: string, bytes: Buffer): void => { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); };
    keep('floor-lamp.png', finalPng(out, frameAt(floor!, 0, 'the floor shot'), 'the floor shot'));
    keep('tinted-floor.png', finalPng(out, frameAt(tinted!, 0, 'the tinted floor shot'), 'the tinted floor shot'));
    keep('study-before.png', finalPng(out, frameAt(study!, 1, 'the study before'), 'the study before'));
    keep('study-after.png', finalPng(out, frameAt(study!, 2, 'the study after'), 'the study after'));
    keep(RECORDING, apngOf(Array.from({ length: MOVE_FRAMES }, (_, n) => finalPng(out, frameAt(move!, n, 'the recording'), `the recording at frame ${n}`)), HOUSE.fps));
    const listed = NAMES.map((n) => `  docs/evidence/476/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[5]}: written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/476/TASTE.json`);
    const c = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(476);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#476.7f015b78');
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
