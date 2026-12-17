import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, TIMEOUT, inconclusive, runGpu, sha256, useDir, useGpu, type JsonValue } from '../1634/helpers.ts';
import { fence, leaf } from '../3257/chains.ts';
import { AC, PICTURE, cardsDoc, drawCall, frameOf, useBase, writeMap } from '../3257/helpers.ts';
import { requireReferenceMac } from './machine.ts';

const bin = useGpu();
const base = useBase();
const dir = useDir();
const SHOTS = join(REPO, 'target', 'acceptance', '3257');
const TASTE = join(REPO, 'tests', 'acceptance', '3257', 'TASTE.json');
const CARDS = ['fence', 'leaf'] as const;
const NAMES = CARDS.flatMap((c) => [`${c}-before.png`, `${c}-after.png`]);

function drawBothCards(binary: string, when: 'before' | 'after'): Buffer[] {
  const out = dir();
  const maps = [writeMap(out, 'fence-map', fence()), writeMap(out, 'leaf-map', leaf())];
  const replies = runGpu(binary, out, CARDS.map((c, i) => drawCall(out, `${c}-${when}`, cardsDoc(`${c}-cards`, maps[i]!.sha), [maps[i]!], ['final'])));
  return replies.map((r, i) => frameOf(out, r, PICTURE, `the ${CARDS[i]!} cards, ${when}`).final!);
}

describe(`${AC[8]} the pictures and the one taste call on them`, () => {
  it(`${AC[8]} the run draws the fence and the leaf card at the four distances before and after, and the recorded call on exactly those says they look right`, () => {
    requireReferenceMac();
    const [before, after] = [drawBothCards(base(), 'before'), drawBothCards(bin(), 'after')];
    const pictures = new Map(CARDS.flatMap((c, i) => [[`${c}-before.png`, before[i]!], [`${c}-after.png`, after[i]!]] as [string, Buffer][]));
    mkdirSync(SHOTS, { recursive: true });
    for (const [name, png] of pictures) writeFileSync(join(SHOTS, name), png);
    const hashes = Object.fromEntries([...pictures].map(([n, png]) => [n, sha256(png)]));
    const listed = NAMES.map((n) => `  ${join('target', 'acceptance', '3257', n)}  ${hashes[n]}`).join('\n');
    console.log(`${AC[8]}: pictures copied from the two runs' final targets:\n${listed}`);
    expect(CARDS.filter((c) => hashes[`${c}-before.png`] === hashes[`${c}-after.png`]), 'the cards this checkout draws exactly as the merge base does').toEqual([]);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner the pictures\n${listed}\nand record the answer in tests/acceptance/3257/TASTE.json (README: The taste call)`);
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof call === 'object' && call !== null && !Array.isArray(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(3257);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#3257.389c0d78');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(c['when']) && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const shots = c['screenshots'];
    expect(typeof shots === 'object' && shots !== null && !Array.isArray(shots), 'TASTE.json: screenshots, by name').toBe(true);
    const recorded = shots as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the four pictures').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(c['who'])}, ${String(c['when'])}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the owner's taste call (${String(c['who'])}, ${String(c['when'])}) says the pictures don't look right${typeof c['note'] === 'string' ? `: ${c['note']}` : ''}`);
    console.log(`${AC[8]}: taste call recorded by ${String(c['who'])} at ${String(c['when'])}: looks right`);
  }, TIMEOUT);
});
