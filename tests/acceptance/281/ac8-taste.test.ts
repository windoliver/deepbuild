import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, TIMEOUT } from '../549/helpers.ts';
import { AC } from './helpers.ts';

const PICTURES = join(REPO, 'docs', 'evidence', '281');
const TASTE = join(REPO, 'tests', 'acceptance', '281', 'TASTE.json');
const NAMES = ['join-refused.png', 'match-overlay.png'];
const CRITERION = AC[8].split(' ')[1]!;
const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

describe(`${AC[8]} the Join prompt showing a refusal with its reason, the match overlay showing each peer's lag, and the one taste call on them`, () => {
  it(`${AC[8]} the recorded call on exactly the check run's pictures says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const missing = NAMES.filter((n) => !existsSync(join(PICTURES, n)));
    if (missing.length) expect.fail(`INCONCLUSIVE: the check run's pictures are not in docs/evidence/281/: ${missing.join(', ')}; this is not a pass`);
    const hashes = Object.fromEntries(NAMES.map((n) => [n, sha256(readFileSync(join(PICTURES, n)))]));
    const listed = NAMES.map((n) => `  ${join('docs', 'evidence', '281', n)}  ${hashes[n]}`).join('\n');
    if (!existsSync(TASTE)) expect.fail(`INCONCLUSIVE: no taste call is recorded: judge\n${listed}\nand record the call in tests/acceptance/281/TASTE.json (README: The taste call); this is not a pass`);
    let call: unknown;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')); } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof call === 'object' && call !== null && !Array.isArray(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, unknown>;
    expect(c['issue'], 'TASTE.json: issue').toBe(281);
    expect(c['criterion'], 'TASTE.json: criterion').toBe(CRITERION);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(c['when']) && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const shots = c['screenshots'];
    expect(typeof shots === 'object' && shots !== null && !Array.isArray(shots), 'TASTE.json: screenshots, by name').toBe(true);
    const recorded = shots as Record<string, unknown>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the two pictures').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) expect.fail(`INCONCLUSIVE: the recorded call (${String(c['who'])}, ${String(c['when'])}) was made on other pictures: ${other.map((n) => `${n} recorded ${String(recorded[n])}, on disk ${hashes[n]}`).join('; ')}; this is not a pass`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right${typeof c['note'] === 'string' ? `: ${c['note']}` : ''}`);
    console.log(`${AC[8]}: taste call recorded by ${String(c['who'])} at ${String(c['when'])}: looks right`);
  }, TIMEOUT);
});
