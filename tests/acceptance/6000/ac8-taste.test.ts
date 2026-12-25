import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, REPO, finalPng, frameOf, inconclusive, isObject, none, obj, requireMetal, runGpu, sha256, shotsOf, useBin, useDir, type JsonObject, type JsonValue } from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const EVIDENCE = join(REPO, 'docs', 'evidence', '6000');
const SCENE = join(EVIDENCE, 'scene.json');
const TASTE = join(REPO, 'tests', 'acceptance', '6000', 'TASTE.json');
const STILLS = ['wall', 'roof', 'open', 'scope'] as const;
const pictureOf = (still: string): string => `held-${still}.png`;

function heldByDrawnCamera(document: JsonObject): string[] {
  const items = obj(document['items'], 'items'); const drawn = document['camera'];
  const holds = (row: JsonValue | undefined): boolean => isObject(row) && isObject(row['held']) && row['held']['camera'] === drawn;
  const collections = isObject(document['collections']) ? Object.values(document['collections']) : [];
  const members = collections.filter(holds).flatMap((c) => (isObject(c) && Array.isArray(c['members']) ? c['members'].map(String) : []));
  return [...new Set([...Object.keys(items).filter((id) => holds(items[id])), ...members])];
}

describe(`${AC[8]} the pictures and the one taste call on them`, () => {
  it(`${AC[8]} the run writes a held weapon and hands against a wall, under a roof, in the open and through a scope's zoom from the renderer's own output, and the recorded call on exactly those says they look right`, () => {
    requireMetal();
    if (!existsSync(SCENE)) inconclusive('docs/evidence/6000/scene.json holds no stills to draw');
    const stills = obj(obj(JSON.parse(readFileSync(SCENE, 'utf8')) as JsonValue, 'scene.json')['stills'], 'scene.json: stills');
    const calls = Object.fromEntries(STILLS.map((s): [string, JsonObject] => [s, { ...obj(stills[s], `the still ${s}`), targets: ['final', 'ids'] }])) as Record<(typeof STILLS)[number], JsonObject>;
    const out = dir();
    const shots = shotsOf(out, calls, (list) => runGpu(gpu(), out, list));
    none(STILLS.flatMap((s) => {
      const held = heldByDrawnCamera(obj(JSON.parse(readFileSync(resolve(REPO, String(calls[s]['doc'])), 'utf8')) as JsonValue, `the document of ${s}`));
      const pixels = held.reduce((sum, id) => sum + shots[s].count(id), 0);
      return held.length > 0 && pixels > 0 ? [] : [`the still ${s} holds ${pixels} pixels of the ${held.length} items its drawn camera holds`];
    }), 'the held items in the stills');
    mkdirSync(EVIDENCE, { recursive: true });
    const hashes = Object.fromEntries(STILLS.map((s) => {
      const png = finalPng(out, frameOf(shots[s].reply, s), s);
      writeFileSync(join(EVIDENCE, pictureOf(s)), png);
      return [pictureOf(s), sha256(png)];
    }));
    const listed = Object.entries(hashes).map(([name, sha]) => `  docs/evidence/6000/${name}  ${sha}`).join('\n');
    console.log(`${AC[8]}: written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/6000/TASTE.json`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect([call['issue'], call['criterion']], 'TASTE.json: the issue and its criterion').toEqual([6000, '#6000.584f61ef']);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = isObject(call['screenshots']) ? call['screenshots'] : {};
    expect(Object.keys(recorded).sort(), 'TASTE.json names the four pictures').toEqual(Object.keys(hashes).sort());
    const others = Object.keys(hashes).filter((name) => recorded[name] !== hashes[name]);
    if (others.length) inconclusive(`the recorded call was made on other pictures than this run's: ${others.join(', ')}; this run's are\n${listed}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right`);
  });
});
