import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeGlb } from '../../1984-redraft-a/fixtures.ts';
import {
  REPO, SHOW_LOOK, SHOW_SKY, camera, frameAt, framesOf, inconclusive, readNamed, requireMetal, sceneAsset, sessionDoc, sha256, sun, useDir, useGpu,
  view3dCall, writeJson, type JsonObject, type JsonValue,
} from '../../428/helpers.ts';
import { add, cross, length, lum, scale, sub, traceable, unit, type V3 } from '../../428/reference.ts';
import { AC, FIXTURE_LICENSE, khronos, runGpu, type SampleName } from './helpers.ts';

const ID = AC[24];
const bin = useGpu();
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '435');
const TASTE = join(REPO, 'tests', 'acceptance', '435', 'materials', 'TASTE.json');
const SHOT: [number, number] = [1280, 800];
const SAMPLES: [SampleName, string][] = [['VertexColorTest', 'khronos-vertex-color.png'], ['UnlitTest', 'khronos-unlit.png'], ['IridescenceLamp', 'khronos-iridescence-lamp.png']];
const NAMES = [...SAMPLES.map(([, n]) => n), 'instanced-trees.png'];
const KEY_LUX = 1.2 * Math.PI * 2 ** (SHOW_LOOK['exposure'] as number);
const SKY_PARAMS = SHOW_SKY['params'] as Record<string, number[]>;
const SHOW_SUN_LUX = KEY_LUX - (Math.PI * (lum(SKY_PARAMS['top']!) + lum(SKY_PARAMS['low']!))) / 2;

function treesGlb(): Buffer {
  const tris: V3[][] = [];
  const crown: V3[][] = []; const trunk: V3[][] = [];
  for (let k = 0; k < 12; k++) {
    const a = (2 * Math.PI * k) / 12; const b = (2 * Math.PI * (k + 1)) / 12;
    const ra: V3 = [Math.cos(a), 1, Math.sin(a)]; const rb: V3 = [Math.cos(b), 1, Math.sin(b)];
    crown.push([[0, 3.5, 0], rb, ra], [[0, 1, 0], ra, rb]);
    const ta: V3 = [0.15 * Math.cos(a), 0, 0.15 * Math.sin(a)]; const tb: V3 = [0.15 * Math.cos(b), 0, 0.15 * Math.sin(b)];
    trunk.push([ta, [tb[0], 1, tb[2]], tb], [ta, [ta[0], 1, ta[2]], [tb[0], 1, tb[2]]]);
  }
  tris.push(...crown, ...trunk);
  const floats: number[] = [];
  for (const t of tris) for (const p of t) floats.push(...p);
  for (const t of tris) { const n = unit(cross(sub(t[1]!, t[0]!), sub(t[2]!, t[0]!))); for (let k = 0; k < 3; k++) floats.push(...n); }
  const rows = 1000;
  const translation: number[] = []; const rotation: number[] = []; const scaleRows: number[] = [];
  for (let i = 0; i < rows; i++) {
    translation.push((i % 40) * 3 - 58.5, 0, Math.floor(i / 40) * 3 - 36);
    const th = (i * 37 * Math.PI) / 180;
    rotation.push(0, Math.sin(th / 2), 0, Math.cos(th / 2));
    const s = 0.8 + (((i * 7919) % 100) / 100) * 0.4;
    scaleRows.push(s, s, s);
  }
  const bin = Buffer.from(new Float32Array([...floats, ...translation, ...rotation, ...scaleRows]).buffer);
  const verts = tris.length * 3; const crownVerts = crown.length * 3;
  const posBytes = verts * 12;
  const views: JsonObject[] = [
    { buffer: 0, byteOffset: 0, byteLength: posBytes }, { buffer: 0, byteOffset: posBytes, byteLength: posBytes },
    { buffer: 0, byteOffset: 2 * posBytes, byteLength: rows * 12 }, { buffer: 0, byteOffset: 2 * posBytes + rows * 12, byteLength: rows * 16 },
    { buffer: 0, byteOffset: 2 * posBytes + rows * 28, byteLength: rows * 12 },
  ];
  const range = (start: number, count: number, view: number, type: string): JsonObject => ({ bufferView: view, byteOffset: start * 12, componentType: 5126, count, type });
  const json: JsonObject = {
    asset: { version: '2.0', generator: '#435 acceptance fixture' }, extensionsUsed: ['EXT_mesh_gpu_instancing'],
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ name: 'forest', mesh: 0, scale: [2, 2, 2], extensions: { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: 4, ROTATION: 5, SCALE: 6 } } } }],
    meshes: [{ name: 'tree', primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, material: 0 }, { attributes: { POSITION: 2, NORMAL: 3 }, material: 1 }] }],
    materials: [
      { name: 'crown', pbrMetallicRoughness: { baseColorFactor: [0.12, 0.35, 0.1, 1], metallicFactor: 0, roughnessFactor: 0.9 } },
      { name: 'bark', pbrMetallicRoughness: { baseColorFactor: [0.3, 0.2, 0.12, 1], metallicFactor: 0, roughnessFactor: 0.9 } },
    ],
    accessors: [
      { ...range(0, crownVerts, 0, 'VEC3'), min: [-1, 0, -1], max: [1, 3.5, 1] }, range(0, crownVerts, 1, 'VEC3'),
      { ...range(crownVerts, verts - crownVerts, 0, 'VEC3'), min: [-0.15, 0, -0.15], max: [0.15, 1, 0.15] }, range(crownVerts, verts - crownVerts, 1, 'VEC3'),
      { bufferView: 2, componentType: 5126, count: rows, type: 'VEC3' }, { bufferView: 3, componentType: 5126, count: rows, type: 'VEC4' },
      { bufferView: 4, componentType: 5126, count: rows, type: 'VEC3' },
    ],
    bufferViews: views, buffers: [{ byteLength: bin.length }],
  };
  return writeGlb(json, bin);
}

function showcase(name: string, sha: string, lo: V3, hi: V3): JsonObject {
  const centre = scale(add(lo, hi), 0.5); const r = length(sub(hi, lo)) / 2;
  const eye = add(centre, scale([0.35, 0.3, 1], (2.4 * r) / length([0.35, 0.3, 1])));
  return sessionDoc(`show-${name}`, SHOT, { cam: camera(eye, centre, 40, { near: r / 100, far: r * 20 }), sky: SHOW_SKY, sun: sun(SHOW_SUN_LUX, [-40, 25, 0]), asset: sceneAsset(sha) });
}
function bounds(tris: { p: V3[] }[]): [V3, V3] {
  const lo: V3 = [Infinity, Infinity, Infinity]; const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const t of tris) for (const p of t.p) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, p[k]!); hi[k] = Math.max(hi[k]!, p[k]!); }
  return [lo, hi];
}

describe(`${ID} the screenshots and the one taste call on them`, () => {
  it(`${ID} the run writes VertexColorTest, UnlitTest, IridescenceLamp and the 1,000 instanced trees from the renderer's own output, and the recorded call on exactly those says they look right`, async () => {
    requireMetal();
    const out = dir();
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    const keep = (name: string, bytes: Buffer): void => { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); };
    for (const [name, file] of SAMPLES) {
      const f = await khronos(name, out);
      const [lo, hi] = bounds(traceable(f.gltf).tris);
      const [r] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, `show-${name}`, showcase(name, f.sha, lo, hi)), look: SHOW_LOOK, size: SHOT, targets: ['final'], assets: f.assets, licenses: f.licenses })]);
      keep(file, readNamed(out, frameAt(framesOf(r!, name), 0, name).final, 'png', name));
    }
    const trees = treesGlb();
    const treesSha = sha256(trees);
    writeFileSync(join(out, treesSha), trees);
    const forest = sessionDoc('show-trees', SHOT, {
      cam: camera([0, 70, 190], [0, 0, 0], 50, { near: 1, far: 2000 }), sky: SHOW_SKY, sun: sun(SHOW_SUN_LUX, [-40, 25, 0]), asset: sceneAsset(treesSha),
    });
    const [t] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'show-trees', forest), look: SHOW_LOOK, size: SHOT, targets: ['final'], assets: { [treesSha]: join(out, treesSha) }, licenses: { [treesSha]: FIXTURE_LICENSE } })]);
    keep('instanced-trees.png', readNamed(out, frameAt(framesOf(t!, 'the instanced trees'), 0, 'the instanced trees').final, 'png', 'the instanced trees'));

    const listed = NAMES.map((n) => `  ${join('docs', 'evidence', '435', n)}  ${hashes[n]}`).join('\n');
    console.log(`${ID}: screenshots written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/435/materials/TASTE.json (README: The taste call)`);
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof call === 'object' && call !== null && !Array.isArray(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(435);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#435.b7c6da53');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (c['screenshots'] ?? {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the four screenshots').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(c['who'])}, ${String(c['when'])}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right${typeof c['note'] === 'string' ? `: ${c['note']}` : ''}`);
    console.log(`${ID}: taste call recorded by ${String(c['who'])} at ${String(c['when'])}: looks right`);
  }, 3_600_000);
});
