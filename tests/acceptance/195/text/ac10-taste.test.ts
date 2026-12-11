// AC10 #195.b3a91ed0: Shown to you: screenshots of the fixture sprites, the transition tiles, the packed atlas and the
// text 128 in the indexed look, taken by the check run from the renderer's own output, are attached to the PR and shown
// to you in the session. Whether they look right is one taste call, recorded; without it the run stays INCONCLUSIVE,
// never PASS, and no criterion above reads a picture to judge it
//
// The check run (README: The taste call): 40 fixture sprites of 16 px packed by atlas.pack into a 512 px atlas, and the
// floor, wall and water transitions (corners_and_sides) packed the same way, each run as its tool; `deep-canvas-render
// raster` draws the sprites and the transition tiles as atlas tile sets over those atlases and the sprites' atlas whole;
// `deep-gpu run` draws "128" in pixel@1/3x5 on the indexed look (`final`). Each PNG is written exactly as the renderer
// wrote it to docs/evidence/195/ with its SHA-256. Then TASTE.json: none, or a call on other pictures, is INCONCLUSIVE,
// never a pass; `looks_wrong` fails; `looks_right` on exactly these pictures passes. It judges no picture.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { inconclusive, readNamed, requireGpu, sha256, type JsonObject } from '../../464/helpers.ts';
import { useDir } from '../../467/helpers.ts';
import { atlasSet, doc, putAssets, rasterLine, rasterLines, type Row } from '../../1653/helpers.ts';
import {
  AC10, CLASSES, PAIRS, PALETTE, REPO, SPRITE_NAMES, TIMEOUT, b64, basePng, drawText, runJob, spritePng, useBuilds,
  writePictures,
} from './helpers.ts';

const built = useBuilds();
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '195');
const TASTE = join(REPO, 'tests', 'acceptance', '195', 'text', 'TASTE.json');
const CRITERION = '#195.b3a91ed0';
const NAMES = ['sprites.png', 'transitions.png', 'atlas.png', 'text-128.png'] as const;
const CELL: [number, number] = [16, 16];

async function packed(tiles: Record<string, Buffer>): Promise<{ atlas: Buffer; index: Record<string, number> }> {
  const bySha = new Map(Object.values(tiles).map((b) => [sha256(b), b]));
  const out = await runJob('atlas.pack', { inputs: Object.fromEntries(Object.entries(tiles).map(([n, b]) => [n, sha256(b)])), cell: CELL, padding: 1, size: 512 }, { tiles: [...bySha.values()].map(b64) });
  expect(Object.keys(out).sort(), 'atlas.pack writes atlas and index').toEqual(['atlas', 'index']);
  return { atlas: out['atlas']!, index: JSON.parse(out['index']!.toString('utf8')) as Record<string, number> };
}
function sheet(id: string, asset: string, rows: Row[], size: [number, number]): JsonObject {
  const set = atlasSet(id, 'a1', asset, CELL, { shape: 'square', cell: CELL }, rows);
  const params = set['params'] as JsonObject;
  params['atlas'] = { ...(params['atlas'] as JsonObject), margin: [1, 1], separation: [2, 2], padding: 1 };
  return doc(id, [(size[0] + 1) * CELL[0], (size[1] + 1) * CELL[1]], [{ ...set, at: { pos: [CELL[0], CELL[1], 0] } }]);
}
function whole(asset: string): JsonObject {
  const set = atlasSet('atlas', 'a1', asset, [512, 512], { shape: 'square', cell: [512, 512] }, [{ cx: 0, cy: 0, tile: 0 }]);
  const params = set['params'] as JsonObject;
  params['atlas'] = { ...(params['atlas'] as JsonObject), padding: 0 };
  return doc('packed-atlas', [544, 544], [{ ...set, at: { pos: [272, 272, 0] } }]);
}

describe(`${AC10} the check run's pictures of the sprites, the transition tiles, the packed atlas and the text 128, and the one taste call on them`, () => {
  it(`${AC10} the check run takes the screenshots from the renderer's own output, and the recorded call on exactly those pictures says they look right; with none the run is INCONCLUSIVE, never PASS`, async () => {
    const sprites = await packed(Object.fromEntries(SPRITE_NAMES.map((n, k) => [n, spritePng(k)])));
    const bases = Object.fromEntries(CLASSES.map((c) => [c, basePng(c)]));
    const made = await runJob('tiles.transitions', {
      bases: Object.fromEntries(CLASSES.map((c) => [c, sha256(bases[c]!)])), pairs: PAIRS, rules: 'corners_and_sides', mask: 'ragged', seed: 195, palette: PALETTE,
    }, { bases: CLASSES.map((c) => b64(bases[c]!)) });
    const list = JSON.parse(made['tiles']?.toString('utf8') ?? '[]') as { name: string; pair: [string, string] }[];
    expect(list.length, 'tiles.transitions lists 47 tiles for each of the three pairs').toBe(141);
    const transitions = await packed(Object.fromEntries(list.map((t) => [t.name, made[`tile.${t.name}`]!])));

    const store = dir();
    const [spriteAsset, transitionAsset] = putAssets(store, [sprites.atlas, transitions.atlas]);
    const spriteRows: Row[] = SPRITE_NAMES.map((n, k) => ({ cx: k % 8, cy: Math.floor(k / 8), tile: sprites.index[n]! }));
    const transitionRows: Row[] = PAIRS.flatMap(([a, b], p) => list.filter((t) => t.pair[0] === a && t.pair[1] === b)
      .map((t, k) => ({ cx: k % 16, cy: p * 4 + Math.floor(k / 16), tile: transitions.index[t.name]! })));
    const lines = [
      rasterLine(dir(), sheet('fixture-sprites', spriteAsset!, spriteRows, [8, 5]), 0, { store, view: { zoom: 4 } }),
      rasterLine(dir(), sheet('transition-tiles', transitionAsset!, transitionRows, [16, 12]), 0, { store, view: { zoom: 3 } }),
      rasterLine(dir(), whole(spriteAsset!), 0, { store, view: { zoom: 2 } }),
    ];
    rasterLines(built('deep-canvas-render'), lines, 'the check run\'s pictures');
    requireGpu();
    const { frame } = drawText(built('deep-gpu'), dir());
    const text = readNamed(dir(), frame.raw['final'], 'png', 'the text 128\'s final frame');

    const files: Record<string, Buffer> = { 'sprites.png': readFileSync(String(lines[0]!['out'])), 'transitions.png': readFileSync(String(lines[1]!['out'])), 'atlas.png': readFileSync(String(lines[2]!['out'])), 'text-128.png': text };
    const hashes = writePictures(SHOTS, files);
    const listed = NAMES.map((n) => `  docs/evidence/195/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC10}: the check run's pictures:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in tests/acceptance/195/text/TASTE.json (README: The taste call)`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, unknown>;
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([195, CRITERION]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && /^\d{4}-\d\d-\d\dT/.test(call['when']) && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (call['screenshots'] ?? {}) as Record<string, unknown>;
    expect(Object.keys(recorded).sort(), 'TASTE.json: screenshots names the four files').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other pictures: ${other.join(', ')} differ from this run's; this run's are written for a new call`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
  }, TIMEOUT);
});
