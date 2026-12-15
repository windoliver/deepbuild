import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, type JsonValue, REPO, assetsOf, backdrop, camera, dataVolume, inconclusive, only, ramp, readNamed, requireMetal, runGpu, sessionDoc, sha256, twoCubeDoc, twoCubes,
  useDir, useGpu, view3dCall, writeGrid, writeJson,
} from './helpers.ts';

const ID = AC[5];
const bin = useGpu();
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '479');
const TASTE = join(REPO, 'tests', 'acceptance', '479', 'TASTE.json');
const NAMES = ['constant-grid.png', 'two-cube-max.png'] as const;
const SIZE: [number, number] = [640, 360];
const THREE_QUARTER = camera([1.1, 0.8, -1.4], [0, 0, 0], 40);

describe(`${ID} the screenshots and the one taste call on them`, () => {
  it(`${ID} the run writes the constant grid and the two-cube maximum-intensity volume from the renderer's own final target, and the owner's recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const constant = writeGrid(out, [64, 64, 64], 'u8', () => 51);
    const cubes = twoCubes(out, 200, 100);
    const constantDoc = sessionDoc('constant-grid', SIZE, { cam: THREE_QUARTER, sky: backdrop(0.18), scan: dataVolume(constant, { window: [0, 102], ramp: ramp(0, 0.1) }) });
    const cubesDoc = { ...twoCubeDoc(cubes, 96, THREE_QUARTER), size: SIZE };
    const replies = runGpu(bin(), out, [
      view3dCall({ doc: writeJson(out, 'constant', constantDoc), size: SIZE, assets: assetsOf(constant), targets: ['final'] }),
      view3dCall({ doc: writeJson(out, 'cubes', cubesDoc), size: SIZE, assets: assetsOf(cubes), targets: ['final'] }),
    ]);
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    NAMES.forEach((name, i) => {
      const bytes = readNamed(out, only(replies[i]!, name).raw['final'], 'png', name);
      writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes);
    });
    const listed = NAMES.map((n) => `  ${join('docs', 'evidence', '479', n)}  ${hashes[n]}`).join('\n');
    console.log(`${ID}: screenshots written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/479/TASTE.json (README: The taste call)`);
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof call === 'object' && call !== null && !Array.isArray(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(479);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#479.0c03f681');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const shots = c['screenshots'];
    expect(typeof shots === 'object' && shots !== null && !Array.isArray(shots), 'TASTE.json: screenshots, by name').toBe(true);
    const recorded = shots as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the two screenshots').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(c['who'])}, ${String(c['when'])}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the owner's taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right${typeof c['note'] === 'string' ? `: ${c['note']}` : ''}`);
    console.log(`${ID}: taste call recorded by ${String(c['who'])} at ${String(c['when'])}: looks right`);
  }, 3_600_000);
});
