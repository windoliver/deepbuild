import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALPHA, FULL, REPO, TIMEOUT, arr, brief, inconclusive, isObject, none, obj, presented, show, useBuilds, useFolders,
  type JsonObject, type JsonValue,
} from '../405/helpers.ts';
import { cycloidalLift } from '../902/geometry.ts';
import { AC, builtSolid, gearItem, mechRun, mechScene, providedCall } from '../902/helpers.ts';
import { CAM, FRAME, GEAR20, PICTURE, camFrameOf, camScene, docId, gearScene, pairFrameOf, pairScene, pictured } from '../902/scenes.ts';
import { animatedPng, blankReading, decodedPng, pixelsChanged, sha256, type Picture } from './pictures.ts';

const build = useBuilds([FULL]);
const folder = useFolders();

const CRITERION = AC[10].split(' ')[1]!;
const SHOWN = join('docs', 'evidence', '902');
const TASTE = join('tests', 'acceptance', '902-redraft-ac10', 'TASTE.json');
const SIZE = PICTURE['size'] as [number, number];
const GEAR_CAMERA_BACK_M = 0.12;
const CAM_AT_ITS_PEAK = 180 * FRAME;
const TURN_FRAMES = 120;
const [GEAR_DOC, PAIR_DOC, CAM_DOC] = [docId(101), docId(102), docId(103)];

interface Still { name: string; what: string; doc: string; t: number }
interface Recording { name: string; what: string; doc: string; framesPerSecond: number }
const STILLS: readonly Still[] = [
  { name: 'gear-20.png', what: 'the 20-tooth gear', doc: GEAR_DOC, t: 0 },
  { name: 'gear-pair-18-36.png', what: 'the 18 and 36-tooth pair meshing', doc: PAIR_DOC, t: 0 },
  { name: 'cam-flat-follower.png', what: 'the cam with its flat follower at the top of its 6.0 mm rise', doc: CAM_DOC, t: CAM_AT_ITS_PEAK },
];
const RECORDINGS: readonly Recording[] = [
  { name: 'gears-turning.apng', what: 'the gears turning', doc: PAIR_DOC, framesPerSecond: 20 },
  { name: 'cam-turning.apng', what: 'the cam turning', doc: CAM_DOC, framesPerSecond: 10 },
];
const frameTimes = (r: Recording): number[] => Array.from({ length: TURN_FRAMES }, (_, k) => (k * 60 * FRAME) / r.framesPerSecond);

const renderBack = (doc: string, t: number): JsonObject => ({ call: 'render_back', session: ALPHA.id, doc, rev: 1, t, size: SIZE });

function gearAxis(bin: string, evidence: string): number {
  const doc = docId(100);
  const [shown, built] = mechRun(bin, evidence, [doc], {}, [show(doc, gearScene(GEAR20, 'gear20')), providedCall(doc)]);
  presented(shown!, 'the 20-tooth gear alone');
  return builtSolid(built!, 'gear20', GEAR20.width, 'the 20-tooth gear').axis;
}

function renderedPng(evidence: string, reply: JsonObject, what: string): Buffer {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what}: render-back draws a 3D revision on a GPU this machine doesn't offer: ${brief(reply, 400)}`);
  expect(reply['outcome'], `${what} is presented by render-back: ${brief(reply, 1500)}`).toBe('presented');
  const snapshots = arr(reply['snapshots'], `${what}: snapshots`);
  expect(snapshots.length, `${what}: render-back returns one snapshot`).toBe(1);
  const named = String(obj(snapshots[0], `${what}: its snapshot`)['sha256']);
  expect(named, `${what}: its snapshot is named by SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const png = readFileSync(join(evidence, named.slice(0, 2), named.slice(2)));
  expect(sha256(png), `${what}: the evidence store holds the snapshot under its own SHA-256`).toBe(named);
  return png;
}

function pictureOf(png: Buffer, what: string): Picture {
  const picture = decodedPng(png);
  expect([picture.width, picture.height], `${what} is drawn at the document's own size`).toEqual(SIZE);
  return picture;
}

function framesThatHold(frames: readonly Picture[], what: string): string[] {
  return frames.flatMap((frame, k) => (k > 0 && pixelsChanged(frames[k - 1]!, frame) === 0 ? [`${what}: frame ${k} is frame ${k - 1} again, pixel for pixel, so nothing turned between them`] : []));
}

function recordedCall(): Record<string, JsonValue> | null {
  if (!existsSync(join(REPO, TASTE))) return null;
  let call: JsonValue;
  try { call = JSON.parse(readFileSync(join(REPO, TASTE), 'utf8')) as JsonValue; } catch (e) { return expect.fail(`${TASTE} is not JSON: ${(e as Error).message}`); }
  expect(isObject(call), `${TASTE} is an object`).toBe(true);
  const c = call as Record<string, JsonValue>;
  expect(c['issue'], `${TASTE}: issue`).toBe(902);
  expect(c['criterion'], `${TASTE}: criterion`).toBe(CRITERION);
  expect(['looks_right', 'looks_wrong'], `${TASTE}: verdict`).toContain(c['verdict']);
  expect(typeof c['who'] === 'string' && c['who'].trim() !== '', `${TASTE}: who made the call`).toBe(true);
  expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), `${TASTE}: when, an ISO 8601 time`).toBe(true);
  return c;
}

const hashesIn = (call: Record<string, JsonValue>, key: string): Record<string, JsonValue> => (isObject(call[key]) ? call[key] : {});

describe(`${AC[10]} the check run's pictures of the gear, the pair and the cam, and the one taste call on them`, () => {
  it(`${AC[10]} the check run takes the 20-tooth gear, the 18 and 36-tooth pair meshing and the cam with its flat follower as stills, and the gears and the cam turning as recordings, from render-back's own frames; the recorded call on exactly those bytes says they look right, and with none the run is INCONCLUSIVE, never PASS`, () => {
    const bin = build(FULL);
    const evidence = folder();
    const lift = cycloidalLift(CAM.rise, 90, 90);
    const scenes: [string, JsonObject, string][] = [
      [GEAR_DOC, mechScene('A 20-tooth gear', pictured({ gear20: gearItem(GEAR20.teeth, GEAR20.module, GEAR20.width) }, gearAxis(bin, evidence), GEAR_CAMERA_BACK_M), PICTURE), 'the 20-tooth gear under its camera'],
      [PAIR_DOC, pairScene(pairFrameOf(bin, evidence), { drivenBy: 'time', picture: true }), 'the 18 and 36-tooth pair under its camera'],
      [CAM_DOC, camScene(camFrameOf(bin, evidence, lift), lift, CAM.baseRadius, true), 'the cam and its flat follower under their camera'],
    ];
    const taken = [...STILLS.map((s) => renderBack(s.doc, s.t)), ...RECORDINGS.flatMap((r) => frameTimes(r).map((t) => renderBack(r.doc, t)))];
    const replies = mechRun(bin, evidence, scenes.map(([doc]) => doc), {}, [...scenes.map(([doc, scene]) => show(doc, scene)), ...taken]);
    scenes.forEach(([, , what], k) => {
      presented(replies[k]!, what);
      expect(replies[k]!['rev'], `${what} is its document's revision 1, the one rendered back`).toBe(1);
    });
    const pngs = replies.slice(scenes.length).map((reply, k) => renderedPng(evidence, reply, `render-back ${k} (${brief(taken[k]!['doc'])} at ${brief(taken[k]!['t'])} flicks)`));

    const files: Record<string, Buffer> = {};
    STILLS.forEach((s, k) => {
      expect(blankReading(pictureOf(pngs[k]!, s.what)), `${s.what} shows in its screenshot, which is not blank`).toBeNull();
      files[s.name] = pngs[k]!;
    });
    RECORDINGS.forEach((r, k) => {
      const frames = pngs.slice(STILLS.length + k * TURN_FRAMES, STILLS.length + (k + 1) * TURN_FRAMES);
      none(framesThatHold(frames.map((png, i) => pictureOf(png, `${r.what}, frame ${i}`)), r.what), `every frame of ${r.what} differs from the frame before it`);
      files[r.name] = animatedPng(frames, r.framesPerSecond);
    });

    mkdirSync(join(REPO, SHOWN), { recursive: true });
    const names = Object.keys(files).sort();
    const hashes: Record<string, string> = {};
    for (const name of names) {
      writeFileSync(join(REPO, SHOWN, name), files[name]!);
      hashes[name] = sha256(files[name]!);
    }
    const listed = names.map((name) => `  ${join(SHOWN, name)}  ${hashes[name]}`).join('\n');
    console.log(`${AC[10]}: written from this run's render-back frames:\n${listed}`);

    const call = recordedCall();
    if (call === null) inconclusive(`no taste call is recorded: attach to the PR and show the owner\n${listed}\nand record the one answer in ${TASTE} (README: The taste call)`);
    const recorded = { ...hashesIn(call, 'screenshots'), ...hashesIn(call, 'recordings') };
    const by = `${String(call['who'])}, ${String(call['when'])}`;
    expect(Object.keys(hashesIn(call, 'screenshots')).sort(), `${TASTE}: screenshots names the three stills`).toEqual(STILLS.map((s) => s.name).sort());
    expect(Object.keys(hashesIn(call, 'recordings')).sort(), `${TASTE}: recordings names the two recordings`).toEqual(RECORDINGS.map((r) => r.name).sort());
    const other = names.filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call (${by}) was made on other bytes than this run's: ${other.map((name) => `${name} recorded ${String(recorded[name])}, drawn ${hashes[name]}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the recorded taste call (${by}) says they don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${AC[10]}: taste call recorded by ${by}: looks right`);
  }, TIMEOUT);
});
