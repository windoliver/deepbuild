import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, LOBES, REPO, SPHERES, TIMEOUT, drawnFiles, expectVerdict, inconclusive, materialRow, obj, runTruth, sha256, useWorld, type JsonValue,
} from './helpers.ts';

const world = useWorld();
const SHOTS = join(REPO, 'docs', 'evidence', '1396');
const TASTE = join(REPO, 'tests', 'acceptance', '1396', 'TASTE.json');
const SHOWN: [string, string, string[]][] = [['spheres', SPHERES, ['lit', 'shadow_band']], ...LOBES.map((lobe): [string, string, string[]] => [lobe, materialRow(lobe), ['sphere']])];

describe('the pictures and the one taste call on them', () => {
  it(`${AC[12]} the lane's own raster and traced frames, their masks and their failing regions are written by this run, and the recorded call on exactly those says they look right`, () => {
    const rows = runTruth(world(), SHOWN.map(([, name]) => name), { keepTwins: true });
    const drawn = new Map(SHOWN.flatMap(([slug, name, regions]) => {
      const row = rows.get(name)!;
      expectVerdict(row, 'PASS');
      return [...drawnFiles(world(), row, regions)].map(([what, bytes]): [string, Buffer] => [`${slug}-${what.replace('_', '-')}.png`, bytes]);
    }));
    mkdirSync(SHOTS, { recursive: true });
    for (const [name, bytes] of drawn) writeFileSync(join(SHOTS, name), bytes);
    const hashes = new Map([...drawn].map(([name, bytes]) => [name, sha256(bytes)]));
    const listed = [...hashes].map(([name, hash]) => `  docs/evidence/1396/${name}  ${hash}`).join('\n');
    console.log(`${AC[12]}: written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/1396/TASTE.json`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([1396, AC[12].split(' ')[1]]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(String(call['who'] ?? '').trim(), 'TASTE.json: who made the call').not.toBe('');
    expect(Number.isNaN(Date.parse(String(call['when']))), 'TASTE.json: when, an ISO 8601 time').toBe(false);
    const recorded = obj(call['screenshots'], 'TASTE.json: screenshots');
    const other = [...new Set([...Object.keys(recorded), ...hashes.keys()])].filter((name) => recorded[name] !== hashes.get(name));
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((name) => `${name} recorded ${String(recorded[name])}, drawn ${String(hashes.get(name))}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right`);
  }, TIMEOUT);
});
