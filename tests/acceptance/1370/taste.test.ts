import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, REPO, TIMEOUT, classedDoc, isObject, matrixDoc, passes, rasterOf, sha256, useRender, useTemp, type JsonObject, type JsonValue,
} from './helpers.ts';

const render = useRender();
const temp = useTemp('taste');
const ID = AC[7];
const SHOTS = join(REPO, 'docs', 'evidence', '1370');
const TASTE = join(REPO, 'tests', 'acceptance', '1370', 'TASTE.json');
const inconclusive = (message: string): never => expect.fail(`INCONCLUSIVE: ${message}`);

describe(`${ID} the classed map and the matrix map with their keys, and the one taste call on them`, () => {
  it(`${ID} the run writes both pictures from raster, and the recorded call on exactly those bytes says they look right`, () => {
    const bin = render();
    const dir = temp();
    const classed = classedDoc('left', ['a', 'b', 'c', 'd', 'e', 'zero', 'gap'], [20, 100, 200, 400, 800, 0, NaN]);
    const matrix = matrixDoc(['lo_lo', 'mid_hi', 'hi_lo', 'hi_hi', 'gap'], [5, 15, 25, 25, 15], [0.5, 2.5, 0.5, 2.5, NaN]);
    passes(bin, classed, 'the classed map');
    passes(bin, matrix, 'the matrix map');
    const files: Record<string, Buffer> = {
      'classed-map.png': readFileSync(rasterOf(bin, classed, dir, 'classed').out),
      'matrix-map.png': readFileSync(rasterOf(bin, matrix, dir, 'matrix').out),
    };
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    for (const [name, bytes] of Object.entries(files)) { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); }
    const names = Object.keys(files);
    const listed = names.map((n) => `  ${join('docs', 'evidence', '1370', n)}  ${hashes[n]}`).join('\n');
    console.log(`${ID}: written from this run's frames:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/1370/TASTE.json (README: The taste call)`);
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(isObject(call), 'TASTE.json is an object').toBe(true);
    const c = call as JsonObject;
    expect(c['issue'], 'TASTE.json: issue').toBe(1370);
    expect(c['criterion'], 'TASTE.json: criterion').toBe(AC[7]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(c['when']) && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    expect(isObject(c['screenshots']), 'TASTE.json: screenshots, by name').toBe(true);
    const recorded = c['screenshots'] as JsonObject;
    expect(Object.keys(recorded).sort(), 'TASTE.json names both pictures').toEqual([...names].sort());
    const other = names.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(c['who'])}, ${String(c['when'])}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right${typeof c['note'] === 'string' ? `: ${c['note']}` : ''}`);
    console.log(`${ID}: taste call recorded by ${String(c['who'])} at ${String(c['when'])}: looks right`);
  }, TIMEOUT);
});
