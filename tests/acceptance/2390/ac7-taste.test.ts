import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EIGHT_LISTED, FIRST_PAGE, MANY_DOC, SET, eightCellsShown, manyCellReplies } from './fixtures.ts';
import { AC, REPO, TIMEOUT, cellsCall, getEvidence, inconclusive, listProblems, none, obj, pageOf, sha256, useBin, useTemp, type JsonValue } from './helpers.ts';

const ID = AC[7];
const bin = useBin('deep-show');
const temp = useTemp();
const HERE = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(REPO, 'target', 'acceptance', '2390');
const TASTE = join(HERE, 'TASTE.json');
const NAMES = ['eight-cells.png', 'page-of-256.png'] as const;
type Name = (typeof NAMES)[number];

describe(`${ID} the mode's snapshot for the eight-cell fixture and for a 256-cell page, and the one taste call on them`, () => {
  it(`${ID} the check run takes both screenshots from the mode's own output, and the recorded call on exactly those pictures says the numbers read clearly; with none the run is INCONCLUSIVE, never PASS`, () => {
    const evidence = temp();
    const eight = eightCellsShown(bin(), evidence, 'packed', 'the check run: the eight-cell fixture');
    none(listProblems(eight, EIGHT_LISTED), 'the check run: the eight-cell fixture\'s snapshot is of its eight cells');
    const [first] = manyCellReplies(bin(), evidence, [cellsCall(MANY_DOC, SET)], 'the check run: a 256-cell page');
    const many = pageOf(first!, evidence, 'the check run: a 256-cell page');
    none(listProblems(many, FIRST_PAGE), 'the check run: the page\'s snapshot is of cells 0 to 255');
    const files: Record<Name, Buffer> = {
      'eight-cells.png': getEvidence(evidence, eight.sha, 'the eight-cell fixture\'s snapshot'),
      'page-of-256.png': getEvidence(evidence, many.sha, 'the 256-cell page\'s snapshot'),
    };
    const hashes = Object.fromEntries(NAMES.map((name) => [name, sha256(files[name])])) as Record<Name, string>;
    expect(hashes['eight-cells.png'], 'the two screenshots are two pictures').not.toBe(hashes['page-of-256.png']);
    mkdirSync(SHOTS, { recursive: true });
    for (const name of NAMES) writeFileSync(join(SHOTS, name), files[name]);
    const listed = NAMES.map((name) => `  ${join('target', 'acceptance', '2390', name)}  ${hashes[name]}`).join('\n');
    console.log(`${ID}: screenshots taken in this run from the mode's own output:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record whether the numbers read clearly in tests/acceptance/2390/TASTE.json (README: The taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    const call = obj(parsed, 'TASTE.json');
    expect(call['issue'], 'TASTE.json: issue').toBe(2390);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(ID);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    const who = call['who'];
    expect(typeof who === 'string' && who.trim() !== '', 'TASTE.json: who made the call').toBe(true);
    const when = call['when'];
    expect(typeof when === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(when) && !Number.isNaN(Date.parse(when)), `TASTE.json: when, an ISO 8601 time, got ${JSON.stringify(when)}`).toBe(true);
    const maker = obj(call['maker'], 'TASTE.json: maker');
    expect(Object.keys(maker).length === 1 && ('person' in maker || 'agent' in maker), `TASTE.json: maker, a person or an agent, got ${JSON.stringify(maker)}`).toBe(true);
    const recorded = obj(call['screenshots'], 'TASTE.json: screenshots, by name');
    expect(Object.keys(recorded).sort(), 'TASTE.json names the two screenshots').toEqual([...NAMES].sort());
    const other = NAMES.filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call (${String(who)}, ${String(when)}) was made on other pictures than this run's: ${other.map((name) => `${name} recorded ${JSON.stringify(recorded[name])}, taken ${hashes[name]}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(who)}, ${String(when)}) says the numbers don't read clearly${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${ID}: taste call recorded by ${String(who)} at ${String(when)} on these pictures: the numbers read clearly`);
  }, TIMEOUT);
});
