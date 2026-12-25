import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ANY_MATCH, CASTLE_SIZE, castle, castleLook, drawing, finalFields, type Through } from './fixtures.ts';
import { AC, REPO, finalPng, frameOf, inconclusive, isObject, requireMetal, runGpu, runWithRays, sha256, useBin, useDir, type JsonObject, type JsonValue } from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '2757');
const TASTE = join(REPO, 'tests', 'acceptance', '2757', 'TASTE.json');
const LENSES: Record<string, Through> = { flat: {}, stereographic: { mapping: 'stereographic' }, equidistant: { mapping: 'equidistant' } };
const NAMES = ['realtime', 'final'].flatMap((how) => Object.keys(LENSES).map((lens) => `castle-${lens}-${how}.png`));

describe(`${AC[11]} the castle through each lens, and the one taste call on it`, () => {
  it(`${AC[11]} the run writes the castle at 96° through the flat view and through each mapping, in real time and as a final, from the renderer's own output, and the recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const calls = (fields: JsonObject): JsonObject[] => Object.values(LENSES).map((through) =>
      drawing(out, castle(through), { look: castleLook(), size: CASTLE_SIZE, packs: [join(REPO, 'packs', 'composites-1.0.0')], targets: ['final'], ...fields }));
    const replies = [...runGpu(gpu(), out, calls({})), ...runWithRays(gpu(), out, calls(finalFields(512, ANY_MATCH)))];
    mkdirSync(SHOTS, { recursive: true });
    const hashes = NAMES.map((name, i) => {
      const png = finalPng(out, frameOf(replies[i]!, name), name);
      writeFileSync(join(SHOTS, name), png);
      return sha256(png);
    });
    const listed = NAMES.map((name, i) => `  docs/evidence/2757/${name}  ${hashes[i]}`).join('\n');
    console.log(`${AC[11]}: written from this run's pixels:\n${listed}`);
    expect(new Set(hashes).size, 'six different pictures').toBe(NAMES.length);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/2757/TASTE.json`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect([call['issue'], call['criterion']], 'TASTE.json: the issue and its criterion').toEqual([2757, '#2757.4ff20276']);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = isObject(call['screenshots']) ? call['screenshots'] : {};
    expect(Object.keys(recorded).sort(), 'TASTE.json names the six pictures').toEqual([...NAMES].sort());
    const others = NAMES.filter((name, i) => recorded[name] !== hashes[i]);
    if (others.length) inconclusive(`the recorded call was made on other pictures than this run's: ${others.join(', ')}; this run's are\n${listed}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right`);
  });
});
