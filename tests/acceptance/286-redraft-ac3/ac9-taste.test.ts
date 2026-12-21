import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, encodeApng } from '../419/helpers.ts';
import { SHOW_LOOK, SHOW_SKY } from '../428/helpers.ts';
import { none } from '../487/helpers.ts';
import { frameOf, framesOf, plainLook, runGpu } from '../526-redraft-b/helpers.ts';
import { REPO, inconclusive, requireMetal, sha256, str, useBin, useDir, writeAsset, writeJson, type JsonValue } from '../526/gpu/helpers.ts';
import { BENDS, CLOSURES, EYE_POSED_AT, armGlb, discOperator, eyelidGlb, eyelidOperator } from './fixtures.ts';
import { AC9, ARM_POSE, EYE_POSE, TIMEOUT, armDoc, elbowPoses, eyeDoc, eyelidPoses, type Frames, type JsonObject, type Painted } from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '286', 'redraft-ac3');
const TASTE = join(REPO, 'tests', 'acceptance', '286-redraft-ac3', 'TASTE.json');
const SIZE: [number, number] = [960, 720];
const FPS = 20;
const CLOSING_FRAMES = 50;
const EYELID = CLOSURES.map(({ t, closure }) => ({ frame: t * FPS, name: `eyelid-closure-${closure}.png` }));
const FOREARM = BENDS.map(({ t, deg }) => ({ frame: t * FPS, name: `forearm-elbow-${deg}.png` }));
const RECORDING = 'eyelid-closing.apng';
const NAMES = [...EYELID, ...FOREARM].map((s) => s.name).concat(RECORDING);

const SUN: JsonObject = { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 0.96, 0.9], shadow: false }, at: { rot: [-40, 25, 0] } };
const camera = (position: number[], target: number[], fov: number, near: number): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near, far: 50 } });
const EYE_STAGE: Record<string, JsonObject> = { cam: camera([EYE_POSED_AT[0] + 0.03, EYE_POSED_AT[1] + 0.008, EYE_POSED_AT[2] + 0.09], EYE_POSED_AT, 24, 0.01), sky: SHOW_SKY, sun: SUN };
const ARM_STAGE: Record<string, JsonObject> = { cam: camera([0.13, 1.12, 1.15], [0.13, 1.09, 0], 36, 0.05), sky: SHOW_SKY, sun: SUN };
const LID: Painted = { operator: eyelidOperator(), material: { base_color: [1, 1, 1, 1], roughness: 0.45, double_sided: true } };
const DISC: Painted = { operator: discOperator([0.8, 0.56, 0.44], [0.08, 0.16, 0.5]), material: { base_color: [1, 1, 1, 1], roughness: 0.6 } };

describe(`${AC9} the eyelid and the forearm: the screenshots, the recording and the one taste call on them`, () => {
  it(`${AC9} the run writes the eyelid at closures 0, 0.5 and 1 with the head turned, the forearm disc at elbow 0, 45 and 90 degrees and a recording of the eyelid closing from the renderer's own output, and the owner's recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const eye = writeAsset(out, eyelidGlb());
    const arm = writeAsset(out, armGlb());
    const view = (doc: JsonObject, asset: { sha: string; path: string }, evaluate: string[], drawn: JsonObject): JsonObject =>
      ({ call: 'view3d', doc: writeJson(out, String(doc['id']), doc), size: SIZE, fps: FPS, from: 0, evaluate, assets: { [asset.sha]: asset.path }, ...drawn });
    const drawn = (frames: number, capture: JsonValue): JsonObject => ({ look: SHOW_LOOK, frames, capture, targets: ['final'] });
    const [bareEye, eyeReply, armReply] = runGpu(gpu(), out, [
      view(eyeDoc('bare-eye', eye.sha, SIZE, EYE_STAGE), eye, EYE_POSE, { look: plainLook(), frames: EYELID.at(-1)!.frame + 1, capture: [] }),
      view(eyeDoc('closing-eye', eye.sha, SIZE, EYE_STAGE, LID), eye, EYE_POSE, drawn(CLOSING_FRAMES, 'every')),
      view(armDoc('bending-arm', arm.sha, SIZE, ARM_STAGE, DISC), arm, ARM_POSE, drawn(FOREARM.at(-1)!.frame + 1, FOREARM.map((s) => s.frame))),
    ]);
    const bare = eyelidPoses(framesOf(bareEye!, 'the eye with no operator'), FPS, 'the eye with no operator');
    console.log(bare.said);
    none(bare.failures, 'the fixture: the lid control and the head at the times the pictures are taken');
    const eyelid = framesOf(eyeReply!, 'the closing eyelid');
    const forearm = framesOf(armReply!, 'the bending arm');
    none([...eyelidPoses(eyelid, FPS, 'the closing eyelid').failures, ...elbowPoses(forearm, FPS, 'the bending arm').failures], 'the poses the pictures show');
    const png = (frames: Frames, n: number, what: string): Buffer => {
      const hash = str(frameOf(frames, n, what)['final'], `${what}: frame ${n}'s final`);
      const bytes = readFileSync(join(out, `${hash}.png`));
      expect(sha256(bytes), `${what}: frame ${n}'s PNG hashes to its name`).toBe(hash);
      return bytes;
    };
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    const keep = (name: string, bytes: Buffer): void => { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); };
    for (const s of EYELID) keep(s.name, png(eyelid, s.frame, 'the closing eyelid'));
    for (const s of FOREARM) keep(s.name, png(forearm, s.frame, 'the bending arm'));
    keep(RECORDING, encodeApng(Array.from({ length: CLOSING_FRAMES }, (_, n) => decodePng(png(eyelid, n, 'the closing eyelid'))), FPS));
    expect(new Set(NAMES.map((n) => hashes[n])).size, 'the six screenshots and the recording are seven different pictures').toBe(NAMES.length);
    const listed = NAMES.map((n) => `  docs/evidence/286/redraft-ac3/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC9}: written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/286-redraft-ac3/TASTE.json`);
    const c = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(286);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#286.eac24c4e');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (c['screenshots'] ?? {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the six screenshots and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right`);
  }, TIMEOUT);
});
