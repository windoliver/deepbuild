import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, DUSK_SKY, REPO, TAU, TIMEOUT, box, camera, f32, inconclusive, look, material, matte, only, operator, readNamed, requireMetal, runGpu, sessionDoc,
  sha256, spot, starFunction, starPng, step, sun, useDir, useGpu, view3dCall, vec3, writeJson, writeNamed, type JsonObject, type JsonValue, type Size,
} from './helpers.ts';

const ID = AC[5];
const bin = useGpu();
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '487');
const TASTE = join(REPO, 'tests', 'acceptance', '487', 'TASTE.json');
const NAMES = ['star-spot-wall.png', 'swaying-grass.png'] as const;
const SIZE: Size = [960, 540];

function starRoomDoc(sha: string): JsonObject {
  return sessionDoc('star-room', SIZE, {
    cam: camera([2.2, 1.4, 4.2], [0, 1.2, 0], 50), sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0.02, 0.02, 0.025], ambient_low: [0.01, 0.01, 0.01] } },
    plaster: matte(0.8), boards: matte(0.35, { base_color: [0.4, 0.28, 0.18, 1] }), star: starFunction(sha),
    wall: box([6, 3, 0.1], [0, 1.5, -0.05], 'plaster'), floor: box([6, 0.1, 5], [0, -0.05, 2.5], 'boards'),
    gobo_spot: spot(800, [0, 1.3, 1.2], [0, 0, 0], { inner: 30, outer: 35, range: 1000, function: 'star', normalize: 'flux' }),
  });
}

function swayingGrassDoc(): JsonObject {
  const sway = operator('Each blade sways with the wind, its tip up to 0.3 m, a wave across the field.', {
    pv: step('position@1', { space: 'world' }), yv: step('split@1', { x: 'pv', pick: 'y' }), xv: step('split@1', { x: 'pv', pick: 'x' }),
    tt: step('t@1'), w: step('mul@1', { a: 'tt', b: TAU * 0.5 }), k: step('mul@1', { a: 'xv', b: 1.5 }), ph: step('add@1', { a: 'w', b: 'k' }),
    s: step('sin@1', { x: 'ph' }), amp: step('mul@1', { a: 's', b: 0.3 }), sx: step('mul@1', { a: 'amp', b: 'yv' }), zero: f32(0),
    o: step('compose@1', { x: 'sx', y: 'zero', z: 'zero' }), c: vec3([0.22, 0.5, 0.12]),
  }, { vertex_offset: 'o', base_color: 'c' }, { offset_max: 0.3 });
  const items: Record<string, JsonObject> = {
    cam: camera([0, 1.3, 5.5], [0, 0.4, 0], 45), sky: DUSK_SKY, sun: sun(30_000, [-35, 30, 0], { shadow: true }),
    soil: matte(0.25, { base_color: [0.3, 0.22, 0.14, 1] }), sway, sway_mat: material({ base_color: [0.25, 0.55, 0.15, 1], roughness: 0.8, op: 'sway' }),
    ground: box([12, 0.2, 8], [0, -0.1, 0], 'soil'),
  };
  for (let i = 0; i < 24; i++) for (let j = 0; j < 8; j++) {
    const x = -3 + i * 0.26 + (j % 2) * 0.13; const z = -1.5 + j * 0.4; const h = 0.7 + 0.3 * (((i * 7 + j * 3) % 5) / 4);
    items[`grass_${i}_${j}`] = box([0.04, h, 0.04], [x, h / 2, z], 'sway_mat');
  }
  return sessionDoc('swaying-grass', SIZE, items);
}

describe(`${ID} the screenshots and the one taste call on them`, () => {
  it(`${ID} the run writes the star-image spot lighting a wall and the swaying grass from the renderer's own output, and the owner's recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const star = writeNamed(out, starPng(), 'png');
    const replies = runGpu(bin(), out, [
      view3dCall({ doc: writeJson(out, 'star-room', starRoomDoc(star.sha)), look: look('filmic', 6), size: SIZE, targets: ['final'], assets: { [star.sha]: star.path } }),
      view3dCall({ doc: writeJson(out, 'grass', swayingGrassDoc()), look: look('filmic', 12), size: SIZE, fps: 4, from: 2, frames: 1, capture: [2], targets: ['final'] }),
    ]);
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    NAMES.forEach((name, i) => {
      const bytes = readNamed(out, only(replies[i]!, name)['final'], 'png', name);
      writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes);
    });
    const listed = NAMES.map((n) => `  ${join('docs', 'evidence', '487', n)}  ${hashes[n]}`).join('\n');
    console.log(`${ID}: screenshots written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/487/TASTE.json (README: The taste call)`);
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof call === 'object' && call !== null && !Array.isArray(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(487);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#487.810039ce');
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
  }, TIMEOUT);
});
