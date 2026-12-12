import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SHOW_LOOK, SHOW_SKY, camera, frameAt, framesOf, inconclusive, look, readNamed, requireMetal, runGpu, sceneAsset, sessionDoc, sha256, sun, view3dCall, writeJson,
  type JsonObject, type JsonValue,
} from '../../428/helpers.ts';
import { lum } from '../../428/reference.ts';
import { AC, FIXTURE_LICENSE, REPO, TIMEOUT, boxes, mapPng, mulberry32, srgb, texturedGlb, useDir, useGpu, uvSphere, type Box, type V3 } from './helpers.ts';

const ID = AC[18];
const bin = useGpu();
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '125');
const MEDIA = join(SHOTS, 'media.json');
const TASTE = join(REPO, 'tests', 'acceptance', '125', 'probe', 'TASTE.json');
const SHOT: [number, number] = [1280, 800];
const KEY_LUX = 1.2 * Math.PI * 2 ** (SHOW_LOOK['exposure'] as number);
const SKY_PARAMS = SHOW_SKY['params'] as Record<string, number[]>;
const SHOW_SUN_LUX = KEY_LUX - (Math.PI * (lum(SKY_PARAMS['top']!) + lum(SKY_PARAMS['low']!))) / 2;
const SPHERE_LOOK = look('filmic', (SHOW_LOOK['exposure'] as number) + Math.log2(0.5 / 0.18));

const HUE = [0.9, 0.7, 0.5];
const inHue = (y: number): [number, number, number] => srgb(HUE.map((c) => (c * y) / lum(HUE)));
const MAP: [number, number] = [512, 256];
const up = (y: number): number => Math.cos((Math.PI * (y + 0.5)) / MAP[1]);
const noise = mulberry32(125);
const CELLS = Array.from({ length: 32 * 16 }, () => 0.2 + 0.6 * noise());
const SPHERES: [string, (x: number, y: number) => readonly number[]][] = [
  ['lit-sphere-painted-light.png', (_x, y) => inHue(0.2 + 0.3 * (1 + up(y)))],
  ['lit-sphere-flat.png', () => inHue(0.5)],
  ['lit-sphere-painted-noise.png', (x, y) => inHue(CELLS[Math.floor(y / 16) * 32 + Math.floor(x / 16)]!)],
  ['lit-sphere-red-cap-white-gills.png', (_x, y) => (up(y) > 0 ? srgb([0.6, 0.05, 0.04]) : srgb([0.85, 0.85, 0.82]))],
];
const CHARACTER = 'generated-character.png';
const NAMES = [CHARACTER, ...SPHERES.map(([n]) => n)];

const ATLAS = 256;
const SKIN = 0; const FACE = 1; const HAIR = 2; const SHIRT = 3; const TROUSERS = 4; const SHOES = 5;
const COLOURS: Record<number, [number, number, number]> = { [SKIN]: [224, 176, 140], [FACE]: [224, 176, 140], [HAIR]: [58, 38, 24], [SHIRT]: [31, 122, 122], [TROUSERS]: [43, 58, 103], [SHOES]: [74, 44, 26] };
function atlasAt(x: number, y: number): readonly number[] {
  const cell = Math.floor(y / 64) * 4 + Math.floor(x / 64);
  const [cx, cy] = [x % 64, y % 64];
  if (cell === FACE) {
    for (const ex of [20, 44]) {
      const d = Math.hypot(cx - ex, cy - 26);
      if (d < 4) return [20, 20, 30];
      if (d < 7) return [245, 245, 245];
    }
    if (cy >= 44 && cy < 48 && cx >= 22 && cx < 42) return [140, 40, 40];
  }
  return COLOURS[cell] ?? [128, 128, 128];
}
const all = (c: number): Box['cells'] => ({ front: c, back: c, top: c, bottom: c, side: c });
function characterGlb(): Buffer {
  const parts: Box[] = [
    { centre: [0.1, 0.45, 0], size: [0.15, 0.82, 0.17], cells: all(TROUSERS) }, { centre: [-0.1, 0.45, 0], size: [0.15, 0.82, 0.17], cells: all(TROUSERS) },
    { centre: [0.1, 0.04, 0.05], size: [0.15, 0.08, 0.28], cells: all(SHOES) }, { centre: [-0.1, 0.04, 0.05], size: [0.15, 0.08, 0.28], cells: all(SHOES) },
    { centre: [0, 1.16, 0], size: [0.44, 0.62, 0.24], cells: all(SHIRT) },
    { centre: [0.29, 1.12, 0], size: [0.12, 0.66, 0.13], cells: { ...all(SHIRT), bottom: SKIN } }, { centre: [-0.29, 1.12, 0], size: [0.12, 0.66, 0.13], cells: { ...all(SHIRT), bottom: SKIN } },
    { centre: [0, 1.52, 0], size: [0.1, 0.1, 0.1], cells: all(SKIN) },
    { centre: [0, 1.68, 0], size: [0.24, 0.26, 0.24], cells: { front: FACE, back: HAIR, top: HAIR, bottom: SKIN, side: SKIN } },
    { centre: [0, 1.66, 0.13], size: [0.04, 0.06, 0.03], cells: all(SKIN) },
  ];
  return texturedGlb('character', boxes(parts, ATLAS), mapPng(ATLAS, ATLAS, atlasAt), '#125 acceptance fixture: a character as a provider delivers it, facing +Z');
}

function view(name: string, glb: Buffer, eye: V3, target: V3, shown: JsonObject, out: string): JsonObject {
  const sha = sha256(glb);
  const path = join(out, sha);
  writeFileSync(path, glb);
  const doc = sessionDoc(name, SHOT, { cam: camera(eye, target, 40), sky: SHOW_SKY, sun: sun(SHOW_SUN_LUX, [-40, 25, 0]), asset: sceneAsset(sha) }, { description: `${name}: a #125 acceptance picture.` });
  return view3dCall({ doc: writeJson(out, name, doc), look: shown, size: SHOT, targets: ['final'], assets: { [sha]: path }, licenses: { [sha]: FIXTURE_LICENSE } });
}

describe(`${ID} the screenshots of a generated character and the lit-sphere fixtures, and the one taste call on them`, () => {
  it(`${ID} the run writes a generated character and the four lit spheres from the renderer's own output, attached by media.json, and the recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const calls = [
      view('generated-character', characterGlb(), [1.6, 1.3, 4.6], [0, 0.9, 0], SHOW_LOOK, out),
      ...SPHERES.map(([name, paint]) => view(name.replace('.png', ''), texturedGlb('sphere', uvSphere(64, 128), mapPng(MAP[0], MAP[1], paint), '#125 acceptance fixture: a lit sphere'), [0, 1.2, 6.2], [0, 0, 0], SPHERE_LOOK, out)),
    ];
    const replies = runGpu(bin(), out, calls);
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    NAMES.forEach((name, i) => {
      const bytes = readNamed(out, frameAt(framesOf(replies[i]!, name), 0, name).final, 'png', name);
      writeFileSync(join(SHOTS, name), bytes);
      hashes[name] = sha256(bytes);
    });
    const listed = NAMES.map((n) => `  ${join('docs', 'evidence', '125', n)}  ${hashes[n]}`).join('\n');
    console.log(`${ID}: screenshots written from this run's pixels:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/125/probe/TASTE.json (README: The taste call)`);
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof call === 'object' && call !== null && !Array.isArray(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(125);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#125.46a2224d');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const shots = c['screenshots'];
    expect(typeof shots === 'object' && shots !== null && !Array.isArray(shots), 'TASTE.json: screenshots, by name').toBe(true);
    const recorded = shots as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the five screenshots').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(c['who'])}, ${String(c['when'])}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);

    const rows: JsonValue = existsSync(MEDIA) ? (JSON.parse(readFileSync(MEDIA, 'utf8')) as JsonValue) : [];
    const attached = new Map((Array.isArray(rows) ? rows : []).map((r) => [String((r as JsonObject)['name']), String((r as JsonObject)['sha256'])]));
    const unattached = NAMES.filter((n) => attached.get(n) !== hashes[n]);
    if (unattached.length) inconclusive(`docs/evidence/125/media.json doesn't list this run's ${unattached.join(', ')} by SHA-256: push them with node scripts/evidence-media.mjs push 125 <file>… and attach them to the PR`);

    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right${typeof c['note'] === 'string' ? `: ${c['note']}` : ''}`);
    console.log(`${ID}: taste call recorded by ${String(c['who'])} at ${String(c['when'])}: looks right`);
  }, TIMEOUT);
});
