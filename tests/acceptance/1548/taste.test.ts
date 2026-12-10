import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, BOARD_SIZE, REPO, VIEW, benchBoard, blocked, inconclusive, liveCall, liveRows, obj, pan, requireMetal, runGpu, sha256, shownAt, upTo, useDeepGpu,
  useDir, writePayload, zoom, type JsonValue, type Shot,
} from './helpers.ts';

const ID = AC[5];
const bin = useDeepGpu();
const dir = useDir();
const SHOTS = join(REPO, 'target', 'acceptance', '1548');
const TASTE = join(REPO, 'tests', 'acceptance', '1548', 'TASTE.json');
const FRAMES = 7;
const NAMES = ['before.png', 'after-pan.png', 'after-zoom.png'] as const;
const SHOWN_AT: Record<(typeof NAMES)[number], number> = { 'before.png': 2, 'after-pan.png': 4, 'after-zoom.png': 7 };

describe(`${ID} the screenshots and the one taste call on them`, () => {
  it(`${ID} the run writes the bench board's screenshots before and after a pan and a 2× zoom, and the recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const doc = writePayload(out, 'board.json', benchBoard(10_000));
    const events = [pan(3, [160, 100]), zoom(5, 2, [BOARD_SIZE[0] / 2, BOARD_SIZE[1] / 2])];
    const [reply] = runGpu(bin(), out, [liveCall([{ session: VIEW, doc, size: BOARD_SIZE }], FRAMES, events, { capture: upTo(FRAMES) })]);
    const rows = liveRows(reply!, FRAMES, 'the bench board in the live view');
    const shots = Object.fromEntries(NAMES.map((n) => [n, shownAt(out, rows, SHOWN_AT[n], BOARD_SIZE, n)])) as Record<(typeof NAMES)[number], Shot>;
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    for (const n of NAMES) { writeFileSync(join(SHOTS, n), shots[n].png); hashes[n] = sha256(shots[n].png); }
    const listed = NAMES.map((n) => `  ${join('target', 'acceptance', '1548', n)}  ${hashes[n]}${shots[n].blank ? '  (blank: one color in every pixel)' : ''}`).join('\n');
    console.log(`${ID}: screenshots written from this run's frames:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/1548/TASTE.json (README: The taste call)`);
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    const c = obj(call, 'TASTE.json');
    expect(c['issue'], 'TASTE.json: issue').toBe(1548);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#1548.2337450d');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = obj(c['screenshots'], 'TASTE.json: screenshots, by name');
    expect(Object.keys(recorded).sort(), 'TASTE.json names the three screenshots').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(c['who'])}, ${String(c['when'])}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    for (const n of NAMES) if (shots[n].blank) blocked(`${n} is blank, one color in every pixel, so the recorded call judged nothing`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the owner's taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right${typeof c['note'] === 'string' ? `: ${c['note']}` : ''}`);
    console.log(`${ID}: taste call recorded by ${String(c['who'])} at ${String(c['when'])}: looks right`);
  });
});
