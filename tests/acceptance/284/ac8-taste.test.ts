import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, encodeApng } from '../419/helpers.ts';
import { SHOW_LOOK, SHOW_SKY } from '../428/helpers.ts';
import {
  AC, CROWD, CROWD_CAMERA, ITEM, REPO, TASTE, TIMEOUT, asFile, crowdAt, frameOf, inconclusive, isObject, logicItem, none, poseWrite, posed, readAll, readTaste,
  refusal, requireMetal, sceneDoc, sha256, str, tableProgram, useBin, useDir, view3d, writeDoc, type File, type JsonObject, type JsonValue, type Reading, type Table,
} from './helpers.ts';
import { BONES, WALK_ROWS, characterGlb, walkPose } from './rig.ts';

const SHOTS = join(REPO, 'docs', 'evidence', '284');
const CRITERION = '#284.9da0562a';
const WALK_SHOT = 15;
const CROWD_SHOT = 20;
const RECORDING_FPS = 30;
const NAMES = ['walk.png', 'crowd.png', 'walk.apng'] as const;
const STAGE: Record<string, JsonObject> = {
  sky: SHOW_SKY,
  sun: { kind: 'light.sun@1', params: { illuminance: 2, color: [1, 1, 1], shadow: true }, at: { rot: [-45, 30, 0] } },
  floor_mat: { kind: 'material@1', params: { base_color: [0.4, 0.4, 0.42, 1], roughness: 0.7 } },
  floor: { kind: 'plate@1', params: { grid: [1, 1], size: [14, 14] }, at: { pos: [0, 0, 0] }, material: 'floor_mat' },
};
const walkTable = (): Table => ({ name: 'walk', slices: 1, rows: Array.from({ length: WALK_ROWS }, (_, r) => walkPose(r)), schedule: Array.from({ length: WALK_ROWS }, (_, k) => [k]) });
const crowdTable = (): Table => ({
  name: 'crowd', slices: CROWD.length, rows: Array.from({ length: WALK_ROWS }, (_, r) => walkPose(r)),
  schedule: Array.from({ length: CROWD_SHOT + 1 }, (_, k) => CROWD.map((_, c) => (k + 7 * c) % WALK_ROWS)),
});

describe(`${AC[8]} the screenshots, the recording and the one taste call on them`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[8]} the check run takes the walk, the eight and a recording of the walk from the renderer's own output, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    requireMetal();
    const out = dir();
    const rig = asFile(out, characterGlb());
    const walk = tableProgram(walkTable());
    const crowd = tableProgram(crowdTable());
    const files: File[] = [rig, asFile(out, walk.bytes), asFile(out, crowd.bytes)];
    const walkDoc = writeDoc(out, sceneDoc({
      id: 'walk-shown-284', title: 'An 87-bone character posed by a logic walk', fps: 60, span: '2s', rig: rig.sha,
      items: { ...STAGE, walk: logicItem(walk, 60, poseWrite(BONES.length)), [ITEM]: posed(rig.sha, 'walk.pose', 0) },
    }));
    const crowdDoc = writeDoc(out, sceneDoc({
      id: 'crowd-shown-284', title: 'Eight characters reading one array', fps: 60, span: '2s', rig: rig.sha, camera: CROWD_CAMERA,
      items: { ...STAGE, crowd: logicItem(crowd, 60, poseWrite(CROWD.length * BONES.length)), ...Object.fromEntries(CROWD.map((id, c) => [id, posed(rig.sha, 'crowd.pose', c * BONES.length, crowdAt(c))])) },
    }));
    const shot = { look: SHOW_LOOK, capture: 'every' as const, targets: ['final'] };
    const [walkShot, crowdShot, recording] = readAll(gpu(), out, [
      view3d({ doc: walkDoc, files, fps: 60, from: WALK_SHOT, frames: 1, size: [960, 720], ...shot }),
      view3d({ doc: crowdDoc, files, fps: 60, from: CROWD_SHOT, frames: 1, size: [1280, 720], ...shot }),
      view3d({ doc: walkDoc, files, fps: RECORDING_FPS, frames: RECORDING_FPS, size: [480, 360], ...shot }),
    ]);
    none([...refusal(walkShot!, 'the walk'), ...refusal(crowdShot!, 'the eight'), ...refusal(recording!, 'the recording')], 'the check run draws its pictures');
    const png = (r: Reading, n: number, what: string): Buffer => {
      const f = frameOf(r, n, what);
      if (typeof f === 'string') return expect.fail(f);
      const hash = str(f.raw['final'], `${what}: frame ${n}'s final target`);
      const bytes = readFileSync(join(out, `${hash}.png`));
      expect(sha256(bytes), `${what}: frame ${n}'s PNG hashes to its name`).toBe(hash);
      return bytes;
    };
    const pictures: Record<string, Buffer> = {
      'walk.png': png(walkShot!, WALK_SHOT, 'the walk'),
      'crowd.png': png(crowdShot!, CROWD_SHOT, 'the eight'),
      'walk.apng': encodeApng(Array.from({ length: RECORDING_FPS }, (_, n) => decodePng(png(recording!, n, 'the recording'))), RECORDING_FPS),
    };
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    for (const n of NAMES) { writeFileSync(join(SHOTS, n), pictures[n]!); hashes[n] = sha256(pictures[n]!); }
    const listed = NAMES.map((n) => `  docs/evidence/284/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[8]}: the check run's pictures:\n${listed}`);

    const call = readTaste();
    if (call === null) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in ${TASTE.slice(REPO.length + 1)}`);
    expect(isObject(call), 'TASTE.json is an object').toBe(true);
    const c = call as JsonObject;
    expect(c['issue'], 'TASTE.json: issue').toBe(284);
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
