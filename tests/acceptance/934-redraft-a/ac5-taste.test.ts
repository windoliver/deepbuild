import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import {
  DOC, at, binOf, encodeApng, evalCall, framesCall, framesOf, pngBytes, pngOf, presented, putEvidence, runShow, scenario,
  showCall, snapshotOf, str, useTemp,
} from '../535/helpers.ts';
import { useRender } from '../536/helpers.ts';
import {
  AC, CELL_PX, EVERY, REPO, SEED, STEPS, atlasPng, editValue, expand, itemParams, seededEdits, terrainAfter, tilesPack, useStore, type Assets, type Grid,
  type JsonObject, type JsonValue, type Steps,
} from '../934/helpers.ts';
import { TASTE, fiveGrid, squareGrid } from './helpers.ts';

prebuild(() => { logicBin(); });
const bin = useRender();
const stores = useStore();
const temp = useTemp();
const EVIDENCE = join(REPO, 'docs', 'evidence', '934');
const NAMES = ['grid-64-after-edits.png', 'grass-5-water.png', 'grid-64-retiling.apng'] as const;
const RECORDED = 30;
const hash = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
const inconclusive = (reason: string): never => expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #934 acceptance tests.' };

function film(ev: string, id: string, g: Grid, steps: Steps, cell: number): JsonObject {
  const assets: Assets = {};
  const params = itemParams(g, steps, tilesPack().ref, EVERY, assets);
  const atlas = putEvidence(ev, atlasPng(g.tiles));
  const listed: Record<string, string> = { atlas };
  for (const [sha, b64] of Object.entries(assets)) listed[`a${sha.slice(0, 12)}`] = putEvidence(ev, Buffer.from(b64, 'base64'));
  const size: [number, number] = [(g.cols + 2) * cell, (g.rows + 2) * cell];
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [size[0] / 2, size[1] / 2, 0], view_width: size[0] } },
    { id: 'g', kind: 'logic@1', name: 'Terrain', order: 'a9', params: { ...params, step_rate: 60 } },
    {
      id: 'floor', kind: 'marks@1', name: 'Floor', order: 'a1', at: { pos: [cell, cell, 0] },
      params: {
        mark: 'image', atlas: { asset: atlas, cell: [CELL_PX, CELL_PX], padding: 1 }, grid: { shape: 'square', cell: [cell, cell], size: [g.cols, g.rows] },
        columns: { tile: { array: 'g.tile', as: 'u16' }, flip: { array: 'g.flip', as: 'u8' } },
      },
    },
  ];
  return {
    format: 1, id, profile: 'film', title: `#934 ${id}`, description: `The #934 acceptance tests' document ${id}.`, size, seed: SEED, camera: 'cam',
    transport: { span: '11s', frame_rate: [60, 1] },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    assets: Object.fromEntries(Object.entries(listed).map(([name, sha]) => [name, { sha256: sha, license: LICENSE }])),
  };
}

describe(`${AC[5]} the check run's pictures of the edited grid and the 5 × 5 grass grid, and the one taste call on them`, () => {
  it(`${AC[5]} the check run takes the screenshots and the recording from the canvas's own frames, and the recorded call on exactly those pictures says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const ev = temp();
    const big = squareGrid('corners_and_sides');
    const small = fiveGrid();
    const track = seededEdits(big, SEED + 7);
    const water: Steps = [[editValue(12, 1)]];
    expand(bin(), stores(big), big, [terrainAfter(big, track, STEPS - 1)]);
    expand(bin(), stores(small), small, [terrainAfter(small, water, 0)]);
    const [G, F] = [DOC(1), DOC(2)];
    const grid = film(ev, 'grid-64', big, track, 8);
    const five = film(ev, 'grass-5', small, water, 16);
    const r = runShow(binOf(), scenario(ev, [G, F], [
      showCall(G, grid), evalCall(G, at(STEPS)), framesCall(G, RECORDED, { from: '0f', pixels: true }),
      showCall(F, five), evalCall(F, at(10)),
    ]), 'AC5 the check run');
    presented(r[0]!, 'the 64 × 64 grid');
    presented(r[3]!, 'the 5 × 5 grass grid');
    const frames = framesOf(r[2]!, RECORDED, 'the grid retiling').map((f, n) => pngOf(ev, str(f['pixel_hash'], `frame ${n}: pixel_hash`), `frame ${n}`));
    const files: Record<string, Buffer> = {
      'grid-64-after-edits.png': pngBytes(pngOf(ev, snapshotOf(r[1]!, 'the grid after the edits'), 'the grid after the edits')),
      'grass-5-water.png': pngBytes(pngOf(ev, snapshotOf(r[4]!, 'the 5 × 5 grass grid with water at (2, 2)'), 'the 5 × 5 grid')),
      'grid-64-retiling.apng': encodeApng(frames, 60),
    };
    const hashes = Object.fromEntries(NAMES.map((n) => [n, hash(files[n]!)]));
    mkdirSync(EVIDENCE, { recursive: true });
    for (const n of NAMES) {
      const path = join(EVIDENCE, n);
      if (!existsSync(path) || hash(readFileSync(path)) !== hashes[n]) writeFileSync(path, files[n]!);
    }
    const listed = NAMES.map((n) => `  docs/evidence/934/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[5]}: the check run's pictures:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in tests/acceptance/934-redraft-a/TASTE.json (README: The taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed), 'TASTE.json is an object').toBe(true);
    const call = parsed as Record<string, JsonValue>;
    expect(call['issue'], 'TASTE.json: issue').toBe(934);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(AC[5]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && /^\d{4}-\d\d-\d\dT/.test(call['when']) && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (call['screenshots'] ?? {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json: screenshots names the three files').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other pictures: ${other.join(', ')} differ from this run's; this run's are written for a new call`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${AC[5]}: taste call recorded by ${String(call['who'])} at ${String(call['when'])}: looks right`);
  }, TIMEOUT);
});
