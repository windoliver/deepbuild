import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COLORED } from '../448/helpers.ts';
import {
  REPO, TIMEOUT, expectLight, finalPng, frameAt, inconclusive, look, requireMetal, sha256, useDir, useGpu, view3d, type JsonObject, type JsonValue,
} from '../476/helpers.ts';
import { CEL, causticDoc, celDoc, panesDoc } from './fixtures.ts';
import { AC, runRays } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '477');
const TASTE = join(REPO, 'tests', 'acceptance', '477', 'TASTE.json');
const FLOOR_LUX = Math.log2(COLORED.sunLux / Math.PI / 0.8);
const PICTURES: Record<string, { doc: () => JsonObject; size: [number, number]; exposure: number }> = {
  'cel-mirror.png': { doc: () => celDoc('cel'), size: CEL.cam.size, exposure: -1 },
  'colored-panes.png': { doc: () => panesDoc('a_first'), size: COLORED.size, exposure: FLOOR_LUX },
  'caustic-pane.png': { doc: causticDoc, size: COLORED.size, exposure: FLOOR_LUX },
};
const NAMES = Object.keys(PICTURES);

describe(`${AC[8]} the screenshots and the one taste call on them`, () => {
  it(`${AC[8]} the run writes the cel sphere over the mirror floor, the colored panes and the caustic pane with rays on from the renderer's own output, and the recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const replies = runRays(gpu(), out, NAMES.map((name) => {
      const { doc, size, exposure } = PICTURES[name]!;
      return view3d(out, name, doc(), size, { look: look({ tone: 'filmic', exposure, export: 64 }), class: 'export', frames: 1, capture: [0], targets: ['final'] });
    }));
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    NAMES.forEach((name, k) => {
      expectLight(replies[k]!, 'rays', name);
      const png = finalPng(out, frameAt(replies[k]!, 0, name), name);
      writeFileSync(join(SHOTS, name), png);
      hashes[name] = sha256(png);
    });
    const listed = NAMES.map((n) => `  docs/evidence/477/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[8]}: written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/477/TASTE.json`);
    const c = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(477);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#477.2e6a79cf');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (c['screenshots'] ?? {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the three screenshots').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right`);
  }, TIMEOUT);
});
