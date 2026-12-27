import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { forGpu } from '../1921/helpers.ts';
import { REPO, asFile, frameOf, readAll, refusal, requireMetal, sha256, str, useBin, useDir, view3d, writeDoc, type Reading } from '../284/helpers.ts';
import { decodePng, encodeApng } from '../419/helpers.ts';
import { SHOW_LOOK, SHOW_SKY } from '../428/helpers.ts';
import { AC, LAB, TIMEOUT, inconclusive, isObject, labWorld, mapOf, none, sceneOf, startAt, type JsonObject, type JsonValue } from './helpers.ts';
import { CHARACTER, DROP_START, SKELETON } from './rig.ts';

const SHOTS = join(REPO, 'docs', 'evidence', '944');
const TASTE = join(REPO, 'tests', 'acceptance', '944', 'TASTE.json');
const CRITERION = '#944.8329002e';
const FPS = 30;
const START_FRAME = DROP_START / 2;
const REST_FRAME = Math.round(3.5 * FPS);
const RECORDING_FPS = 15;
const RECORDING_FRAMES = 4 * RECORDING_FPS;
const NAMES = ['start.png', 'rest.png', 'limp.apng'] as const;
const STAGE: Record<string, JsonObject> = {
  cam: { kind: 'camera@1', params: { projection: 'perspective', position: [4, 2.4, 5.5], target: [0, 1.5, 0], fov: 50, near: 0.1, far: 100 } },
  sky: SHOW_SKY,
  sun: { kind: 'light.sun@1', params: { illuminance: Math.PI, color: [1, 1, 1], shadow: true }, at: { rot: [-45, 30, 0] } },
  floor_mat: { kind: 'material@1', params: { base_color: [0.4, 0.4, 0.42, 1], roughness: 0.7 } },
  floor: { kind: 'mark.box@1', params: { size: [14, 0.02, 14] }, at: { pos: [0, -0.01, 0] }, material: 'floor_mat' },
};

describe(`${AC[7]} the screenshots, the recording and the one taste call on them`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[7]} the check run takes the character at the ragdoll's start and at rest after the drop, and a recording of it going limp, from the renderer's own output, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    requireMetal();
    const out = dir();
    const rig = asFile(out, CHARACTER.glb);
    const scene = sceneOf({
      title: 'A ragdoll dropped from 2 m', sha: rig.sha, at: [0, 2, 0], clip: 'neck_turn', span: '4s', items: STAGE,
      world: labWorld({ rate: 60, gravity: true, floor: true, map: mapOf(SKELETON, () => 'free') }),
    });
    const doc = writeDoc(out, forGpu(scene, 'drop-944'));
    const shot = { look: SHOW_LOOK, capture: 'every' as const, targets: ['final'] };
    const tracks = { tracks: { [LAB]: [startAt(DROP_START)] } };
    const [startShot, restShot, recording] = readAll(gpu(), out, [
      { ...view3d({ doc, files: [rig], fps: FPS, from: START_FRAME, frames: 1, size: [960, 720], ...shot }), ...tracks },
      { ...view3d({ doc, files: [rig], fps: FPS, from: REST_FRAME, frames: 1, size: [960, 720], ...shot }), ...tracks },
      { ...view3d({ doc, files: [rig], fps: RECORDING_FPS, frames: RECORDING_FRAMES, size: [480, 360], ...shot }), ...tracks },
    ]);
    none([...refusal(startShot!, 'the start'), ...refusal(restShot!, 'the rest'), ...refusal(recording!, 'the recording')], 'the check run draws its pictures');
    const png = (r: Reading, n: number, what: string): Buffer => {
      const f = frameOf(r, n, what);
      if (typeof f === 'string') return expect.fail(f);
      const hash = str(f.raw['final'], `${what}: frame ${n}'s final target`);
      const bytes = readFileSync(join(out, `${hash}.png`));
      expect(sha256(bytes), `${what}: frame ${n}'s PNG hashes to its name`).toBe(hash);
      return bytes;
    };
    const pictures: Record<string, Buffer> = {
      'start.png': png(startShot!, START_FRAME, 'the start'),
      'rest.png': png(restShot!, REST_FRAME, 'the rest'),
      'limp.apng': encodeApng(Array.from({ length: RECORDING_FRAMES }, (_, n) => decodePng(png(recording!, n, 'the recording'))), RECORDING_FPS),
    };
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    for (const n of NAMES) { writeFileSync(join(SHOTS, n), pictures[n]!); hashes[n] = sha256(pictures[n]!); }
    const listed = NAMES.map((n) => `  docs/evidence/944/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[7]}: the check run's pictures:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in tests/acceptance/944/TASTE.json`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue;
    expect(isObject(call), 'TASTE.json is an object').toBe(true);
    const c = call as JsonObject;
    expect(c['issue'], 'TASTE.json: issue').toBe(944);
    expect(c['criterion'], 'TASTE.json: criterion').toBe(CRITERION);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (isObject(c['screenshots']) ? c['screenshots'] : {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the two screenshots and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.join(', ')}; this run's are written for a new call`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right`);
  }, TIMEOUT);
});
