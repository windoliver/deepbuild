import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, encodeApng } from '../419/helpers.ts';
import { SHOW_LOOK, SHOW_SKY } from '../428/helpers.ts';
import {
  AC9, REPO, TIMEOUT, frameOf, framesOf, inconclusive, none, requireMetal, runGpu, sha256, str, useBin, useDir, writeAsset, writeJson, type JsonObject, type JsonValue,
} from './helpers.ts';
import { ARM_BONES, POSES, armCall, armGlb, elbowGaps, litArmDoc } from './forearm.ts';
import { CLOSURES, EYE_BONES, EYE_FPS, EYE_FRAMES, closureGaps, eyeDoc, eyeGlb } from './eye.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const SHOWN = 'docs/evidence/286/redraft2-ac3';
const CALL = 'tests/acceptance/286-redraft2-ac3/TASTE.json';
const SIZE: [number, number] = [960, 720];
const LIDS = CLOSURES.map((c) => ({ frame: c.frame, name: `eyelid-closure-${c.closure}.png` }));
const ELBOWS = POSES.map((p) => ({ frame: p.t, name: `forearm-elbow-${p.degrees}.png` }));
const RECORDING = 'eyelid-closing.apng';
const NAMES = [...LIDS, ...ELBOWS].map((s) => s.name).concat(RECORDING);

const eyeCall = (doc: string, asset: { sha: string; path: string }, extra: JsonObject): JsonObject =>
  ({ call: 'view3d', doc, look: SHOW_LOOK, size: SIZE, from: 0, frames: EYE_FRAMES, fps: EYE_FPS, evaluate: EYE_BONES, assets: { [asset.sha]: asset.path }, ...extra });

describe(`${AC9} the eyelid, the forearm disc, the recording and the one taste call on them`, () => {
  it(`${AC9} the fixture's head, with no operator, stands turned 40° and tilted 20° while its closure bone goes from 0 through 0.5 to 1 at the frames the pictures show`, () => {
    requireMetal();
    const out = dir();
    const asset = writeAsset(out, eyeGlb);
    const [reply] = runGpu(gpu(), out, [eyeCall(writeJson(out, 'eye', eyeDoc(asset.sha, SHOW_SKY, false)), asset, {})]);
    none(closureGaps(framesOf(reply!, 'the eye with no operator')), 'the head and the closure of the eye with no operator');
  }, TIMEOUT);

  it(`${AC9} the run writes the eyelid at closures 0, 0.5 and 1 with the head turned, the forearm disc at elbow 0°, 45° and 90° and a recording of the eyelid closing from the renderer's own output, and the owner's recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const eye = writeAsset(out, eyeGlb); const arm = writeAsset(out, armGlb);
    const pictures: JsonObject = { capture: 'every', targets: ['final'] };
    const [lidReply, armReply] = runGpu(gpu(), out, [
      eyeCall(writeJson(out, 'eye', eyeDoc(eye.sha, SHOW_SKY, true)), eye, pictures),
      armCall(writeJson(out, 'arm', litArmDoc(arm.sha, SHOW_SKY)), arm, { look: SHOW_LOOK, size: SIZE, evaluate: ARM_BONES, ...pictures }),
    ]);
    const lids = framesOf(lidReply!, 'the closing eyelid'); const elbows = framesOf(armReply!, 'the bending forearm');
    none([...closureGaps(lids), ...elbowGaps(elbows)], 'the poses the pictures show');
    const png = (frames: Map<number, JsonObject>, n: number, what: string): Buffer => {
      const hash = str(frameOf(frames, n, what)['final'], `${what}: frame ${n}'s final`);
      const bytes = readFileSync(join(out, `${hash}.png`));
      expect(sha256(bytes), `${what}: frame ${n}'s PNG hashes to its name`).toBe(hash);
      return bytes;
    };
    mkdirSync(join(REPO, SHOWN), { recursive: true });
    const hashes: Record<string, string> = {};
    const keep = (name: string, bytes: Buffer): void => { writeFileSync(join(REPO, SHOWN, name), bytes); hashes[name] = sha256(bytes); };
    for (const { frame, name } of LIDS) keep(name, png(lids, frame, 'the closing eyelid'));
    for (const { frame, name } of ELBOWS) keep(name, png(elbows, frame, 'the bending forearm'));
    keep(RECORDING, encodeApng(Array.from({ length: EYE_FRAMES }, (_, n) => decodePng(png(lids, n, 'the closing eyelid'))), EYE_FPS));
    expect(new Set(Object.values(hashes)).size, 'the three lids, the three elbows and the recording are seven different pictures').toBe(NAMES.length);
    const listed = NAMES.map((n) => `  ${SHOWN}/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC9}: written from this run's pixels:\n${listed}`);
    if (!existsSync(join(REPO, CALL))) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in ${CALL}`);
    const c = JSON.parse(readFileSync(join(REPO, CALL), 'utf8')) as Record<string, JsonValue>;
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
