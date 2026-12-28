import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, HALL, HALL_LOOK, REPO, ROOMS, type JsonObject, type JsonValue, bake, box, camera, hallDoc, inconclusive, look, matte, mirrorish, only, physicalSky,
  readNamed, reflectionProbe, requireMetal, roomsDoc, runGpu, sessionDoc, sha256, sphere, sun, toward, useDir, useGpu, view3dCall, writeJson,
} from './helpers.ts';

const ID = AC[12];
const bin = useGpu();
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '447');
const TASTE = join(REPO, 'tests', 'acceptance', '447', 'TASTE.json');
const NAMES = ['atmosphere-sunset.png', 'shafts-hall.png', 'probes-rooms.png'] as const;
const SUNSET_SIZE: [number, number] = [640, 360];

function sunsetDoc(): JsonObject {
  const stone = { material: 'stone' };
  return sessionDoc('castle-sunset', SUNSET_SIZE, {
    cam: camera([0, 2, -14], [0, 6, 30], 65), sky: physicalSky(), stone: matte(0.5), grass: matte(0.2),
    ground: box([600, 0.2, 600], [0, -0.1, 0], { material: 'grass' }),
    keep: box([6, 12, 6], [0, 6, 18], stone), tower_l: box([3, 16, 3], [-8, 8, 22], stone), tower_r: box([3, 16, 3], [8, 8, 22], stone), wall: box([16, 6, 1.5], [0, 3, 22], stone),
    sun: sun(100_000, toward(4), { shadow: true }),
  });
}

describe(`${ID} the screenshots and the one taste call on them`, () => {
  it(`${ID} the run writes the atmosphere with its tinted sun, light shafts through fog and rooms lit by reflection and irradiance probes from the renderer's own output, and the owner's recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const rooms = roomsDoc({ id: 'probe-rooms', extraItems: { chrome: mirrorish(), ball: sphere(0.5, [-1.5, 0.5, 0.8], { material: 'chrome' }), mirror: reflectionProbe([-2, 1.5, 0], [4, 3, 4]) } });
    const roomsPath = writeJson(out, 'rooms', rooms);
    const baked = bake(bin(), out, roomsPath, 'grid');
    const replies = runGpu(bin(), out, [
      view3dCall({ doc: writeJson(out, 'sunset', sunsetDoc()), look: look('filmic', 14), size: SUNSET_SIZE, targets: ['final'] }),
      view3dCall({ doc: writeJson(out, 'hall', hallDoc()), look: HALL_LOOK, size: HALL.size, targets: ['final'] }),
      view3dCall({ doc: roomsPath, look: look('filmic', 3), size: ROOMS.size, targets: ['final'], assets: { [baked.grid.sha]: baked.grid.path }, bakes: { 'bake.rooms': { inputs: baked.inputs.key, grid: baked.grid.sha } } }),
    ]);
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    NAMES.forEach((name, i) => {
      const bytes = readNamed(out, only(replies[i]!, name).final, 'png', name);
      writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes);
    });
    const listed = NAMES.map((n) => `  ${join('docs', 'evidence', '447', n)}  ${hashes[n]}`).join('\n');
    console.log(`${ID}: screenshots written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/447/TASTE.json (README: The taste call)`);
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof call === 'object' && call !== null && !Array.isArray(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(447);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#447.56857fb8');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const shots = c['screenshots'];
    expect(typeof shots === 'object' && shots !== null && !Array.isArray(shots), 'TASTE.json: screenshots, by name').toBe(true);
    const recorded = shots as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the three screenshots').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(c['who'])}, ${String(c['when'])}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the owner's taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right${typeof c['note'] === 'string' ? `: ${c['note']}` : ''}`);
    console.log(`${ID}: taste call recorded by ${String(c['who'])} at ${String(c['when'])}: looks right`);
  }, 3_600_000);
});
