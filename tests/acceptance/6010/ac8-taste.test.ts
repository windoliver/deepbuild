import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO } from '../549/helpers.ts';
import { AC, TIMEOUT, inconclusive } from './helpers.ts';

const MEDIA = join(REPO, 'docs', 'evidence', '6010', 'media.json');
const TASTE = join(REPO, 'tests', 'acceptance', '6010', 'TASTE.json');
const NAMES = ['join-prompt.png', 'join-refused.png', 'four-copies.png'];
const CRITERION = AC[8].split(' ')[1]!;

describe(`${AC[8]} the Join prompt naming the host, a refusal on it and four copies of the arena side by side, and the one taste call on them`, () => {
  it(`${AC[8]} the attached pictures are listed in media.json and the recorded call on exactly their hashes says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    if (!existsSync(MEDIA)) inconclusive('docs/evidence/6010/media.json is missing, so no picture is attached (node scripts/evidence-media.mjs push 6010 <file>…)');
    const rows = JSON.parse(readFileSync(MEDIA, 'utf8')) as { name?: string; sha256?: string }[];
    const listed = Object.fromEntries(NAMES.map((n) => [n, rows.find((r) => r.name === n)?.sha256]));
    const missing = NAMES.filter((n) => typeof listed[n] !== 'string');
    if (missing.length) inconclusive(`media.json lists no ${missing.join(', ')}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: judge ${NAMES.map((n) => `${n} ${listed[n]}`).join(', ')} and record the call in tests/acceptance/6010/TASTE.json`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, unknown>;
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([6010, CRITERION]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const shots = (call['screenshots'] ?? {}) as Record<string, unknown>;
    const other = NAMES.filter((n) => shots[n] !== listed[n]);
    if (other.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other pictures than those attached: ${other.join(', ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
  }, TIMEOUT);
});
