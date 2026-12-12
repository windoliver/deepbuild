import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AC, ARC, type JsonValue, QUARTER_ARC, REPO, TWO_SQUARES, buildGpu, finalPng, inconclusive, lineOf, requireMetal, runGcodeTool, runGpu, sceneWith, segmentCount, sha256,
  view3dCall, writeJson,
} from './helpers.ts';

const ID = AC[2];
const SHOTS = join(REPO, 'docs', 'evidence', '473');
const TASTE = join(REPO, 'tests', 'acceptance', '473', 'TASTE.json');
const NAMES = ['two-squares.png', 'arc-chords.png'] as const;
let out = '';
afterEach(() => { if (out) rmSync(out, { recursive: true, force: true }); out = ''; });

describe(`${ID} the screenshots and the one taste call on them`, () => {
  it(`${ID} the run draws the two-square toolpath's and the quarter arc's mark.line fragments from the renderer's own final target, and the owner's recorded call on exactly those says they look right`, () => {
    requireMetal();
    const squares = lineOf(runGcodeTool(TWO_SQUARES), 'the two-square G-code');
    expect(segmentCount(squares, 'the two-square line'), 'the two-square fragment draws its 8 extrude moves').toBe(8);
    const arc = lineOf(runGcodeTool(QUARTER_ARC), 'the quarter arc');
    expect(segmentCount(arc, 'the arc line'), 'the quarter arc, which never extrudes, draws its 90 feed chords').toBe(ARC.chords);
    const bin = buildGpu();
    out = mkdtempSync(join(tmpdir(), 'deep-473-'));
    const replies = runGpu(bin, out, [
      view3dCall(writeJson(out, 'two-squares', sceneWith('two-squares', squares, [0.045, 0.012, 0.03], [0.01, 0.0003, -0.01]))),
      view3dCall(writeJson(out, 'arc-chords', sceneWith('arc-chords', arc, [0.005, 0.03, 0.03], [0.005, 0.001, 0.005]))),
    ]);
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    NAMES.forEach((name, i) => {
      const bytes = finalPng(out, replies[i]!, name);
      writeFileSync(join(SHOTS, name), bytes);
      hashes[name] = sha256(bytes);
    });
    const listed = NAMES.map((n) => `  ${join('docs', 'evidence', '473', n)}  ${hashes[n]}`).join('\n');
    console.log(`${ID}: screenshots written from this run's frames:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/473/TASTE.json (README: The taste call)`);
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof call === 'object' && call !== null && !Array.isArray(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(473);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#473.1e7080f5');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const shots = c['screenshots'];
    expect(typeof shots === 'object' && shots !== null && !Array.isArray(shots), 'TASTE.json: screenshots, by name').toBe(true);
    const recorded = shots as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the two screenshots').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(c['who'])}, ${String(c['when'])}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the owner's taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right${typeof c['note'] === 'string' ? `: ${c['note']}` : ''}`);
    console.log(`${ID}: taste call recorded by ${String(c['who'])} at ${String(c['when'])}: looks right`);
  }, 3_600_000);
});
