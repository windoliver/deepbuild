import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, PALETTE, REPO, TIMEOUT, deliver, drawArgs, drawingWorld, enlarged, job, mixedGrid1024, png, recorded1024, sha256, shaOf, statusOf, stored, unpng,
  withGridOver,
} from './helpers.ts';

const SHOTS = join(REPO, 'docs', 'evidence', '2373');
const TASTE = join(REPO, 'tests', 'acceptance', '2373', 'pixel', 'TASTE.json');
const CRITERION = '#2373.84e56e89';
const NAMES = ['recorded-result.png', 'snapped-8x.png', 'refused-with-grid.png'] as const;
const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

describe(`${AC[7]} the check run's pictures of the recorded, snapped and refused results, and the one taste call on them`, () => {
  it(`${AC[7]} the check run takes the recorded result, its snapped frame at 8 times its size and the refused result under the asked grid from the job's own output, and the recorded call on exactly those pictures says the snapped frame looks right; with none the run is INCONCLUSIVE, never PASS`, async () => {
    const kept = recorded1024();
    const mixed = mixedGrid1024();
    const w = await drawingWorld();
    deliver(w, { kept: kept.bytes, refused: png(mixed) });
    const snapped = await job(w, drawArgs('kept', [64, 64], 16, PALETTE));
    const refused = await job(w, drawArgs('refused', [64, 64], 16, PALETTE));
    expect(statusOf(snapped), `the 1,024 px result is snapped and kept: ${snapped.text.slice(0, 1200)}`).toBe('done');
    expect(statusOf(refused), `the result off the asked grid is refused: ${refused.text.slice(0, 1200)}`).toBe('refused');
    const frame = stored(w, shaOf(snapped, 'frame.0'));
    expect(frame, `the snapped frame.0 ${shaOf(snapped, 'frame.0')} is in the evidence store`).not.toBeNull();

    const files: Record<(typeof NAMES)[number], Buffer> = {
      'recorded-result.png': kept.bytes,
      'snapped-8x.png': png(enlarged(unpng(frame!), 8)),
      'refused-with-grid.png': png(withGridOver(mixed, 16)),
    };
    mkdirSync(SHOTS, { recursive: true });
    const hashes = Object.fromEntries(NAMES.map((n) => { writeFileSync(join(SHOTS, n), files[n]); return [n, sha256(files[n])]; }));
    const listed = NAMES.map((n) => `  docs/evidence/2373/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[7]}: the check run's pictures:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in tests/acceptance/2373/pixel/TASTE.json (README: The taste call)`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, unknown>;
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([2373, CRITERION]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (call['screenshots'] ?? {}) as Record<string, unknown>;
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other pictures: ${other.join(', ')} differ from this run's; this run's are written for a new call`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says the snapped frame doesn't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
  }, TIMEOUT);
});
