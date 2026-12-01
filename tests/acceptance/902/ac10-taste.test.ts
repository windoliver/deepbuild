import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FULL, REPO, TIMEOUT, arr, brief, inconclusive, obj, presented, show, useBuilds, useFolders, type JsonObject, type JsonValue } from '../405/helpers.ts';
import { decodePng, encodeApng } from '../467/helpers.ts';
import { cycloidalLift } from './geometry.ts';
import { AC, gearItem, mechRun, mechScene } from './helpers.ts';
import { CAM, FRAME, PICTURE, camFrameOf, camScene, docId, pairFrameOf, pairScene, pictured } from './scenes.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const ID = AC[10].split(' ')[1]!;
const SHOTS = join(REPO, 'docs', 'evidence', '902');
const TASTE = join(REPO, 'tests', 'acceptance', '902', 'TASTE.json');
const [GEAR, PAIR, CAMS] = [docId(1), docId(2), docId(3)];
const RECORDED = 60;
const STILL = 15;
const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const drawn = (doc: string, frame: number): JsonObject => ({ call: 'eval', doc, t: frame * FRAME, pixels: true });

function pngOf(evidence: string, reply: JsonObject, what: string): Buffer {
  expect(reply['outcome'], `${what} is evaluated: ${brief(reply, 800)}`).toBe('evaluated');
  const sha = String(obj(arr(reply['snapshots'], `${what}: snapshots`)[0], `${what}: snapshots[0]`)['sha256']);
  const path = join(evidence, sha.slice(0, 2), sha.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds the renderer's frame ${sha}`).toBe(true);
  return readFileSync(path);
}

describe(`${AC[10]} the pictures and the one taste call on them`, () => {
  it(`${AC[10]} the run takes screenshots of the 20-tooth gear, the 18 and 36-tooth pair meshing and the cam with its flat follower, and a recording of the gears and the cam turning, from the renderer's own output, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const pair = pairFrameOf(bin(FULL), folder());
    const lift = cycloidalLift(CAM.rise, 90, 90);
    const cam = camFrameOf(bin(FULL), folder(), lift);
    const evidence = folder();
    const replies = mechRun(bin(FULL), evidence, [GEAR, PAIR, CAMS], {}, [
      show(GEAR, mechScene('A 20-tooth gear', pictured({ gear20: gearItem(20, 2, 6) }, pair.axis, 0.12), PICTURE)), drawn(GEAR, 0),
      show(PAIR, pairScene(pair, { drivenBy: 'time', picture: true })), ...Array.from({ length: RECORDED }, (_, j) => drawn(PAIR, 2 * j)),
      show(CAMS, camScene(cam, lift, CAM.baseRadius, true)), ...Array.from({ length: RECORDED }, (_, j) => drawn(CAMS, 12 * j)),
    ]);
    presented(replies[0]!, 'the 20-tooth gear');
    presented(replies[2]!, 'the pair turning');
    presented(replies[3 + RECORDED]!, 'the cam turning under its follower');
    const pairFrames = Array.from({ length: RECORDED }, (_, j) => pngOf(evidence, replies[3 + j]!, `the pair's frame ${2 * j}`));
    const camFrames = Array.from({ length: RECORDED }, (_, j) => pngOf(evidence, replies[4 + RECORDED + j]!, `the cam's frame ${12 * j}`));
    expect(sha256(pairFrames[0]!), 'the gears turn between the recording\'s frames').not.toBe(sha256(pairFrames[STILL]!));
    expect(sha256(camFrames[0]!), 'the cam turns between the recording\'s frames').not.toBe(sha256(camFrames[STILL]!));
    const files: Record<string, Buffer> = {
      'gear-20.png': pngOf(evidence, replies[1]!, 'the 20-tooth gear'),
      'pair-18-36.png': pairFrames[STILL]!,
      'cam-flat.png': camFrames[STILL]!,
      'pair-turning.apng': encodeApng(pairFrames.map((b) => decodePng(b)), 30),
      'cam-turning.apng': encodeApng(camFrames.map((b) => decodePng(b)), 30),
    };
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    for (const [name, bytes] of Object.entries(files)) { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); }
    const listed = Object.entries(hashes).map(([name, sha]) => `  ${join('docs', 'evidence', '902', name)}  ${sha}`).join('\n');
    console.log(`${AC[10]}: written from this run's frames:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/902/TASTE.json (README: The taste call)`);
    const call = obj(JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue, 'TASTE.json');
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([902, ID]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = obj(call['files'], 'TASTE.json: files, by name');
    const other = [...new Set([...Object.keys(recorded), ...Object.keys(hashes)])].filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other bytes than this run's: ${other.map((name) => `${name} recorded ${String(recorded[name] ?? 'nothing')}, drawn ${hashes[name] ?? 'nothing'}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
  }, TIMEOUT);
});
