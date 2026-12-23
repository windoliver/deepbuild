import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { drawing, look, walkerByPond } from './fixtures.ts';
import { AC, REPO, finalPng, frameOf, inconclusive, isObject, requireMetal, runGpu, sha256, useBin, useDir, type JsonObject, type JsonValue } from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '2758');
const TASTE = join(REPO, 'tests', 'acceptance', '2758', 'TASTE.json');
const NAMES = ['walker-own-eyes.png', 'walker-onlooker.png'] as const;

describe(`${AC[10]} the screenshots and the one taste call on them`, () => {
  it(`${AC[10]} the run writes a walker's shadow on the ground ahead of it and its shape in a pond, through its own camera and through a second one, from the renderer's own output, and the recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const shot: JsonObject = { class: 'export', targets: ['final'], look: look({ tone: 'filmic', exposure: 0, samples: 64 }) };
    const replies = runGpu(gpu(), out, [drawing(out, walkerByPond('own_eyes'), shot), drawing(out, walkerByPond('onlooker'), shot)]);
    mkdirSync(SHOTS, { recursive: true });
    const hashes = NAMES.map((name, i) => {
      const png = finalPng(out, frameOf(replies[i]!, name), name);
      writeFileSync(join(SHOTS, name), png);
      return sha256(png);
    });
    const listed = NAMES.map((name, i) => `  docs/evidence/2758/${name}  ${hashes[i]}`).join('\n');
    console.log(`${AC[10]}: written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/2758/TASTE.json`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect([call['issue'], call['criterion']], 'TASTE.json: the issue and its criterion').toEqual([2758, '#2758.268cc622']);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = isObject(call['screenshots']) ? call['screenshots'] : {};
    expect(Object.keys(recorded).sort(), 'TASTE.json names the two screenshots').toEqual([...NAMES].sort());
    const others = NAMES.filter((name, i) => recorded[name] !== hashes[i]);
    if (others.length) inconclusive(`the recorded call was made on other pictures than this run's: ${others.join(', ')}; this run's are\n${listed}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right`);
  });
});
