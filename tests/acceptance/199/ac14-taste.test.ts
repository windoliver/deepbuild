import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Size } from './formula.ts';
import { ITEM, REPO, SLOW, decodePng, encodeApng, encodePng, frameAt, framesOf, inconclusive, meshItem, namedFile, requireMetal, runGpu, sceneDoc, sha256, useBin, useFolder, viewCall, type Image, type JsonObject, type JsonValue } from './helpers.ts';
import { FLYOVER, MIB, flyover, scanDoc, useBuilt } from './terrain.ts';
import { POSES, threeLevel } from './trees.ts';

const gpu = useBin('deep-gpu');
const folder = useFolder();
const land = useBuilt('heightmap');
const scan = useBuilt('points');
const SHOTS = join(REPO, 'target', 'acceptance', '199');
const TASTE = join(REPO, 'tests', 'acceptance', '199', 'TASTE.json');
const NAMES = ['terrain-flyover.png', 'scan.png', 'three-level.png', 'flyover.apng'] as const;
const REC: Size = [480, 270];
const REC_EVERY = 5;
const SHOT_AT = 75;

function finals(doc: JsonObject, store: string, frames: number[], what: string): Image[] {
  const out = folder();
  const calls = frames.map((n) => viewCall(out, { doc, store, look: 'filmic', cls: 'export', fps: FLYOVER.fps, from: n, frames: 1, capture: 'every' }));
  return runGpu(gpu(), out, calls).map((reply, k) => decodePng(namedFile(out, frameAt(framesOf(reply, what), frames[k]!, what)['final'], 'png', `${what}: frame ${frames[k]!}`)));
}

describe('#199.b959f08e shown to you', () => {
  it('#199.b959f08e the run writes screenshots of the 64 km terrain flyover, the 50M-point scan and the three-level fixture tree and a recording of the flyover from the renderer\'s own output, and the recorded call on exactly those says they look right', () => {
    requireMetal();
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    const keep = (name: string, bytes: Buffer): void => { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); };
    const terrain = land();
    const points = scan();
    const store = folder();
    const fixture = threeLevel(store);
    const flight = flyover(terrain.tree.tree, terrain.tree.sha, 512 * MIB);
    keep('terrain-flyover.png', encodePng(finals(flight, terrain.w.store, [SHOT_AT], 'the terrain flyover')[0]!));
    keep('scan.png', encodePng(finals(scanDoc(points.tree.tree, points.tree.sha), points.w.store, [0], 'the scan')[0]!));
    keep('three-level.png', encodePng(finals(sceneDoc('three-level-shown', { items: { [ITEM]: meshItem(fixture.sha) }, eye: POSES[3]!, target: [0, 0, 0], far: 40_000 }), store, [0], 'the three-level tree')[0]!));
    const recorded = Array.from({ length: FLYOVER.frames / REC_EVERY }, (_, k) => k * REC_EVERY);
    keep('flyover.apng', encodeApng(finals({ ...flight, size: [...REC] }, terrain.w.store, recorded, 'the flyover recording'), FLYOVER.fps / REC_EVERY));

    const listed = NAMES.map((n) => `  ${join('target', 'acceptance', '199', n)}  ${hashes[n]}`).join('\n');
    console.log(`#199.b959f08e: screenshots and recording written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/199/TASTE.json (README: The taste call)`);
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof call === 'object' && call !== null && !Array.isArray(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(199);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#199.b959f08e');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(c['when']) && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const shots = c['screenshots'];
    expect(typeof shots === 'object' && shots !== null && !Array.isArray(shots), 'TASTE.json: screenshots, by name').toBe(true);
    const named = shots as Record<string, JsonValue>;
    expect(Object.keys(named).sort(), 'TASTE.json names the three screenshots and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => named[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(c['who'])}, ${String(c['when'])}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(named[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the owner's taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right${typeof c['note'] === 'string' ? `: ${c['note']}` : ''}`);
    console.log(`#199.b959f08e: taste call recorded by ${String(c['who'])} at ${String(c['when'])}: looks right`);
  }, SLOW);
});
