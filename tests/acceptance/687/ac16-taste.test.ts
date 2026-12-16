import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, REPO, TIMEOUT, inconclusive, lesson, sha256, type JsonValue } from './helpers.ts';

const ID = AC[16];
const CRITERION = '#687.b78765b2';
const SHEET = join(REPO, 'docs', 'evidence', '687', 'contact-sheet.png');
const TASTE = join(REPO, 'tests', 'acceptance', '687', 'TASTE.json');

describe(`${ID} the one taste call on the lesson's contact sheet`, () => {
  it(`${ID} the call recorded on exactly the contact sheet says it looks right; without it the run is INCONCLUSIVE, never PASS`, () => {
    lesson();
    if (!existsSync(SHEET)) inconclusive('the piece\'s contact sheet is not at docs/evidence/687/contact-sheet.png');
    const hash = sha256(readFileSync(SHEET));
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof call === 'object' && call !== null && !Array.isArray(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(687);
    expect(c['criterion'], 'TASTE.json: criterion').toBe(CRITERION);
    if (c['verdict'] === null) inconclusive(`no taste call is recorded: show the owner docs/evidence/687/contact-sheet.png (${hash}) in the app and record the answer in tests/acceptance/687/TASTE.json`);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const shots = c['screenshots'] as Record<string, JsonValue> | null;
    if (!shots || shots['contact-sheet.png'] !== hash) inconclusive(`the recorded call was made on another contact sheet: recorded ${String(shots?.['contact-sheet.png'])}, on disk ${hash}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the owner's taste call (${String(c['who'])}, ${String(c['when'])}) says it doesn't look right${typeof c['note'] === 'string' ? `: ${c['note']}` : ''}`);
  }, TIMEOUT);
});
