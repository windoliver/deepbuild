import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { encodeApng } from '../../419/helpers.ts';
import { SHOW_LOOK, SHOW_SKY } from '../../428/helpers.ts';
import {
  AC9, ARM_VIEW, REPO, TIMEOUT, eyelidItems, finalOf, forearmItems, frameOf, framesOf, inconclusive, requireMetal, runGpu, sceneDoc, sha256, useBin, useDir, view3d, writeAsset, writeJson,
  type Image, type JsonObject, type JsonValue,
} from './helpers.ts';
import { ARM, BALL, EYE, eyelid, eyelidAt, forearm } from './rigs.ts';
import { applyPoint } from '../../526/evaluation/rig.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '286');
const TASTE = join(REPO, 'tests', 'acceptance', '286', 'eyelid', 'TASTE.json');
const SIZE: [number, number] = [960, 720];
const EYE_FPS = 20;
const EYE_FRAMES = 41;
const ARM_FPS = 2;
const EYELID: [number, string][] = [[0, 'eyelid-closure-0.png'], [20, 'eyelid-closure-0.5.png'], [40, 'eyelid-closure-1.png']];
const DISC: [number, string][] = [[0, 'forearm-disc-elbow-0.png'], [2, 'forearm-disc-elbow-45.png'], [4, 'forearm-disc-elbow-90.png']];
const RECORDING = 'eyelid-closing.apng';
const NAMES = [...EYELID.map(([, n]) => n), ...DISC.map(([, n]) => n), RECORDING];

const eye = eyelid();
const arm = forearm();
const centre = applyPoint(eyelidAt(eye, 0).ball, BALL);
const EYE_CAMERA: JsonObject = {
  kind: 'camera@1', params: { projection: 'perspective', position: [centre[0] + 0.075, centre[1] + 0.03, centre[2] + 0.05], target: centre, fov: 25, near: 0.005, far: 10 },
};

describe(`${AC9} the eyelid and the forearm disc: the screenshots, the recording and the one taste call on them`, () => {
  it(`${AC9} the run writes the eyelid at closures 0, 0.5 and 1 with the head turned and the forearm disc at elbow 0°, 45° and 90°, with a recording of the eyelid closing, from the renderer's own output, and the owner's recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const eyeAsset = writeAsset(out, eye.glb);
    const armAsset = writeAsset(out, arm.glb);
    const eyeDoc = writeJson(out, 'eyelid', sceneDoc({
      id: 'eyelid-taste-286', title: 'An eyelid closing over an ellipsoid eyeball with the head turned 40° and tilted 20°', size: SIZE, span: '4s', fps: EYE_FPS,
      item: EYE, sha: eyeAsset.sha, clip: 'blink', items: eyelidItems(eyeAsset.sha, EYE_CAMERA, SHOW_SKY),
    }));
    const armDoc = writeJson(out, 'forearm', sceneDoc({
      id: 'forearm-taste-286', title: 'A disc painted in a forearm\'s bind space as the elbow bends', size: ARM_VIEW.size, span: '4s', fps: ARM_FPS,
      item: ARM, sha: armAsset.sha, clip: 'bend', items: forearmItems(armAsset.sha, SHOW_SKY),
    }));
    const [eyeReply, armReply] = runGpu(gpu(), out, [
      view3d({ doc: eyeDoc, asset: eyeAsset, look: SHOW_LOOK, size: SIZE, fps: EYE_FPS, frames: EYE_FRAMES, extra: { capture: 'every', targets: ['final'] } }),
      view3d({ doc: armDoc, asset: armAsset, look: SHOW_LOOK, size: ARM_VIEW.size, fps: ARM_FPS, frames: 5, extra: { capture: DISC.map(([n]) => n), targets: ['final'] } }),
    ]);
    const eyeFrames = framesOf(eyeReply!, 'the eyelid');
    const armFrames = framesOf(armReply!, 'the forearm disc');
    const png = (frames: Map<number, JsonObject>, n: number, what: string): { bytes: Buffer; image: Image } => finalOf(out, frameOf(frames, n, what), `${what}: frame ${n}`);
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    const keep = (name: string, bytes: Buffer): void => { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); };
    EYELID.forEach(([n, name]) => keep(name, png(eyeFrames, n, 'the eyelid').bytes));
    DISC.forEach(([n, name]) => keep(name, png(armFrames, n, 'the forearm disc').bytes));
    keep(RECORDING, encodeApng(Array.from({ length: EYE_FRAMES }, (_, n) => png(eyeFrames, n, 'the eyelid').image), EYE_FPS));
    expect(new Set(EYELID.map(([, n]) => hashes[n])).size, 'the three eyelid screenshots are three different pictures').toBe(EYELID.length);
    expect(new Set(DISC.map(([, n]) => hashes[n])).size, 'the three forearm screenshots are three different pictures').toBe(DISC.length);
    const listed = NAMES.map((n) => `  docs/evidence/286/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC9}: written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/286/eyelid/TASTE.json`);
    const c = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(286);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#286.eac24c4e');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (c['screenshots'] ?? {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the three eyelid screenshots, the three forearm screenshots and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right`);
  }, TIMEOUT);
});
