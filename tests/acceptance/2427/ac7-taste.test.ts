import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { artOf, sword } from './fixtures.ts';
import { AC, REPO, TIMEOUT, cellsOfPicture, editMade, eightTimes, inconclusive, ranEdit, sha256, shaOf, statusOf, stored, unpng } from './helpers.ts';

const SHOTS = join(REPO, 'target', 'evidence', '2427');
const TASTE = join(REPO, 'tests', 'acceptance', '2427', 'TASTE.json');
const CRITERION = '#2427.61581a4a';
const NAMES = ['source-8x.png', 'request-8x.png', 'result-8x.png', 'stored-8x.png'] as const;

describe(`${AC[7]} the check run's pictures of the sword edit, and the one taste call on them`, () => {
  it(`${AC[7]} the check run takes the source, the request picture, the result and the stored frame at 8 times their size with the region outlined from the job's own output, and the recorded call on exactly those pictures says the edit looks right; with none the run is INCONCLUSIVE, never PASS`, async () => {
    const ran = await ranEdit(sword());
    expect(statusOf(ran.r), `the sword edit is done: ${ran.r.text.slice(0, 1200)}`).toBe('done');
    const frame = stored(ran.w, shaOf(ran.r, 'frame.0'));
    const request = stored(ran.w, shaOf(ran.r, 'request'));
    expect([Boolean(frame), Boolean(request)], 'the stored frame.0 and the request picture are in the evidence store').toEqual([true, true]);
    const region = editMade(ran.r)['region'] as number[] | undefined;
    const [cols, rows] = [ran.e.drawn.w, ran.e.drawn.h];
    const files: Record<(typeof NAMES)[number], Buffer> = {
      'source-8x.png': eightTimes(artOf(unpng(ran.source.bytes)), region, [ran.e.room[0], ran.e.room[1]]),
      'request-8x.png': eightTimes(cellsOfPicture(unpng(request!), cols, rows), region),
      'result-8x.png': eightTimes(cellsOfPicture(unpng(ran.result), cols, rows), region),
      'stored-8x.png': eightTimes(artOf(unpng(frame!)), region),
    };
    mkdirSync(SHOTS, { recursive: true });
    const hashes = Object.fromEntries(NAMES.map((n) => { writeFileSync(join(SHOTS, n), files[n]); return [n, sha256(files[n])]; }));
    const listed = NAMES.map((n) => `  target/evidence/2427/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[7]}: the check run's pictures:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in tests/acceptance/2427/TASTE.json (README: The taste call)`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, unknown>;
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([2427, CRITERION]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (call['screenshots'] ?? {}) as Record<string, unknown>;
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other pictures: ${other.join(', ')} differ from this run's; this run's are written for a new call`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says the edit doesn't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
  }, TIMEOUT);
});
