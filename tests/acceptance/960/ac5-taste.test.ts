import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { above, stage, writeBattle } from './fixtures.ts';
import {
  AC, CRITERION, REPO, TIMEOUT, binOf, encodeApng, finalOf, frameAt, framesOf, inconclusive, pngBytes, prebuild, requireMetal, runView, sha256,
  useTemp, viewCall, type JsonObject, type JsonValue,
} from './helpers.ts';

prebuild(['deep-gpu']);
const temp = useTemp();
const EVIDENCE = join(REPO, 'docs', 'evidence', '960');
const TASTE = join(REPO, 'tests', 'acceptance', '960', 'TASTE.json');
const SHOTS = [
  ['field-3000m-1080p.png', 3000, 1], ['field-3000m-4k.png', 3000, 2], ['field-50m-1080p.png', 50, 1], ['field-50m-4k.png', 50, 2],
] as const;
const RECORDING = 'zoom-3000m-to-50m.apng';
const NAMES = [...SHOTS.map(([name]) => name), RECORDING];
const ZOOM_FRAMES = 30;
const zoomHeight = (j: number): number => 3000 * (50 / 3000) ** (j / (ZOOM_FRAMES - 1));

describe(`${AC[5]} the check run's pictures of the battlefield and the one taste call on them`, () => {
  it(`${AC[5]} the check run takes the 2,000 units from 3,000 m and at 50 m at 1080p and at 4K with health bars, and the zoom between, from the renderer's own output; with no call recorded on exactly those pictures it is INCONCLUSIVE, never PASS`, () => {
    requireMetal();
    const out = temp();
    const s = stage(out, 'field');
    const shot = (name: string, height: number, scale: number): JsonObject =>
      viewCall({ doc: writeBattle(out, name, s, 'field', above(height, 40), true), assets: s.assets, pixel_scale: scale, capture: [0], targets: ['final'] });
    const calls = [
      ...SHOTS.map(([name, height, scale]) => shot(name, height, scale)),
      ...Array.from({ length: ZOOM_FRAMES }, (_, j) => shot(`zoom-${j}`, zoomHeight(j), 1)),
    ];
    const replies = runView(binOf('deep-gpu'), out, calls, 'AC5 the check run');
    const picture = (n: number, what: string) => finalOf(out, frameAt(framesOf(replies[n]!, what), 0, what), what);
    const files: Record<string, Buffer> = Object.fromEntries(SHOTS.map(([name], n) => [name, pngBytes(picture(n, name))]));
    files[RECORDING] = encodeApng(Array.from({ length: ZOOM_FRAMES }, (_, j) => picture(SHOTS.length + j, `the zoom at ${zoomHeight(j).toFixed(0)} m`)), 10);
    const hashes = Object.fromEntries(NAMES.map((n) => [n, sha256(files[n]!)]));
    mkdirSync(EVIDENCE, { recursive: true });
    for (const n of NAMES) {
      const path = join(EVIDENCE, n);
      if (!existsSync(path) || sha256(readFileSync(path)) !== hashes[n]) writeFileSync(path, files[n]!);
    }
    const listed = NAMES.map((n) => `  docs/evidence/960/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[5]}: the check run's pictures:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in tests/acceptance/960/TASTE.json (README: The taste call)`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect(call['issue'], 'TASTE.json: issue').toBe(960);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(CRITERION[5]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (call['screenshots'] ?? {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json: screenshots names the five files').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other pictures: ${other.join(', ')} differ from this run's`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
  }, 2 * TIMEOUT);
});
