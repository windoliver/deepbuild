import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hero55, mage56 } from './fixtures.ts';
import { AC, REPO, inconclusive, pngOf, sha256, show, spriteCast, unpng } from './helpers.ts';

const SHOTS = join(REPO, 'target', 'evidence', '2428');
const TASTE = join(REPO, 'tests', 'acceptance', '2428', 'TASTE.json');
const CRITERION = '#2428.c18e1035';
const NAME = 'cast-4x.png';

describe(`${AC[7]} the cast picture the check run takes, and the one taste call on it`, () => {
  it(`${AC[7]} sprite.cast on the hero and the mage keeps one cast picture through deep.evidence.put and cites it as evidence, and the recorded call on exactly that picture says the cast stands together; with none the run is INCONCLUSIVE, never PASS`, async () => {
    const c = await spriteCast({ hero: pngOf(hero55()), mage: pngOf(mage56()) }, { reference: 'hero', heights: { mage: 1 } });
    expect(c.puts.length, `sprite.cast calls deep.evidence.put once, for the cast picture: ${show(c.puts.map((p) => p.path))}`).toBe(1);
    const picture = c.puts[0]!.bytes;
    const hash = sha256(picture);
    expect(() => unpng(picture), 'the cast picture is a PNG').not.toThrow();
    expect(show(c.evidence).includes(hash), `the check's evidence cites the cast picture ${hash}: ${show(c.evidence)}`).toBe(true);
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(join(SHOTS, NAME), picture);
    const listed = `  target/evidence/2428/${NAME}  ${hash}`;
    console.log(`${AC[7]}: the check run's cast picture:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach this to the PR, show it to the owner\n${listed}\nand record the answer in tests/acceptance/2428/TASTE.json (README: The taste call)`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, unknown>;
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([2428, CRITERION]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (call['screenshots'] ?? {}) as Record<string, unknown>;
    if (recorded[NAME] !== hash) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on another picture than this run's ${hash}; this run's is written for a new call`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says the cast doesn't stand together${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
  });
});
