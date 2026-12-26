import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, encodeApng } from '../419/helpers.ts';
import { TIMEOUT, arr, ask, baked, inconclusive, isObject, none, num, obj, prebuild, sceneBake, show, statesOf, str, useTemp } from '../251/helpers.ts';
import { LOOK, cleanBuilds, forGpu, gpu, readPng, sha256 } from '../524/helpers.ts';
import { frameFailures, framesNeeded, readingsOf, spanFailures, type Frame, type Reading } from './frames.ts';
import { CAR, FIRST_FRAME, SCENES, SIZE, STEP_RATE, WORLD, sceneOf, type JsonObject, type Scene } from './scenes.ts';

const ID = '#5985.6ed24aab';
const MOST_BYTES = 8_000_000;

prebuild();
cleanBuilds();
const temp = useTemp();

function drawnFrames(reply: JsonObject, count: number, what: string): JsonObject[] {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} is drawn, not refused: ${show(reply)}`).toBeUndefined();
  const frames = arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
  expect(frames.map((f) => num(f['frame'], `${what}: a frame's number`)), `${what} holds frames ${FIRST_FRAME} to ${FIRST_FRAME + count - 1}`).toEqual(Array.from({ length: count }, (_, n) => FIRST_FRAME + n));
  return frames;
}

function* pictures(out: string, frames: readonly JsonObject[], what: string): Generator<Frame> {
  for (const f of frames) {
    const n = num(f['frame'], `${what}: a frame's number`);
    const picks = new Map(Object.entries(obj(f['picks'], `${what}: frame ${n}: picks`)).map(([pick, id]) => [Number(pick), str(id, `${what}: frame ${n}: picks.${pick}`)]));
    yield { n, final: decodePng(readPng(out, f['final'], `${what}: frame ${n}`)), ids: decodePng(readPng(out, f['ids'], `${what}: frame ${n}'s items`)), picks };
  }
}

const least = (readings: readonly Reading[], of: (r: Reading) => number): string => Math.min(...readings.map(of)).toFixed(2);
const summary = (s: Scene, readings: readonly Reading[]): string =>
  `${s.name}: ${readings.length} frames at ${s.fps} fps; at the least, the car fills ${least(readings, (r) => 100 * r.share)}% of the frame ${least(readings, (r) => r.margin)} px from its edge, its outline ${least(readings, (r) => r.outline)} from what is behind it, beside ${least(readings, (r) => r.marks)} points of the floor's lines ${least(readings, (r) => r.markContrast)} from the floor`;

function recordedCall(recordings: Record<string, string>): string {
  const files = Object.entries(recordings).map(([name, sha]) => `${name} ${sha}`).join(', ');
  const path = process.env['DEEPBUILD_TASTE_5985'];
  if (!path || !existsSync(path)) inconclusive(`no taste call is recorded on these recordings (${files}); show them and record the call in a file named by DEEPBUILD_TASTE_5985`);
  const record = obj(JSON.parse(readFileSync(path, 'utf8')) as JsonObject, 'the taste record');
  expect(record['criterion'], 'the taste record: criterion').toBe(ID);
  expect(['looks_right', 'looks_wrong'], 'the taste record: verdict').toContain(record['verdict']);
  expect(str(record['who'], 'the taste record: who').trim(), 'the taste record says who made the call').not.toBe('');
  expect(Date.parse(str(record['when'], 'the taste record: when')), 'the taste record: when is a time').not.toBeNaN();
  const maker = obj(record['maker'], 'the taste record: maker');
  const person = typeof maker['person'] === 'string' && maker['person'].trim() !== '';
  const agent = isObject(maker['agent']) && 'model' in maker['agent'] && 'session' in maker['agent'];
  expect(Object.keys(maker).length === 1 && (person || agent), `the taste record: maker is one person or one agent {model, session}: ${show(maker)}`).toBe(true);
  const named = obj(record['recordings'], 'the taste record: recordings');
  const same = Object.keys(named).length === SCENES.length && Object.entries(recordings).every(([name, sha]) => named[name] === sha);
  if (!same) inconclusive(`the taste call at ${path} was made on other recordings (${show(named)}) than this run's (${files})`);
  return str(record['verdict'], 'the taste record: verdict');
}

describe(`${ID} one taste call on a recording of the handbrake turn, the lockup and the lockup on the ice floor`, () => {
  it(`${ID} the three recordings, from the renderer's own frames, show the car clear of its surroundings from before its brake until it rests, and the recorded taste call says they look right`, () => {
    const calls = SCENES.map((s) => sceneBake(sceneOf(s, null), WORLD, s.span * STEP_RATE, { track: s.track, frame_rate: `${STEP_RATE}/1`, read: [CAR] }));
    const bakes = ask(calls, undefined, 'the three scenes\' worlds');
    const states = SCENES.map((s, i) => statesOf(baked(bakes[i], `the ${s.name} world`), CAR, s.span * STEP_RATE + 1, s.name));
    none(SCENES.flatMap((s, i) => spanFailures(s, states[i]!)), 'each recording runs from before the brake until the car rests');
    if (process.platform !== 'darwin') inconclusive(`the renderer draws its frames on macOS's Metal device; this is ${process.platform}`);

    const out = temp();
    const counts = SCENES.map((s, i) => framesNeeded(s, states[i]!)!);
    const replies = gpu(out, SCENES.map((s, i) => {
      const doc = join(out, `${s.name}.json`);
      writeFileSync(doc, JSON.stringify(forGpu(sceneOf(s, states[i]!), `${s.name}-5985`)));
      return { call: 'view3d', look: LOOK, doc, size: SIZE, fps: s.fps, from: FIRST_FRAME, frames: counts[i]!, capture: 'every', targets: ['final', 'ids'], tracks: { [WORLD]: s.track } };
    }));

    const keep = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), 'deep-5985-taste-b');
    mkdirSync(keep, { recursive: true });
    const recordings: Record<string, string> = {};
    const failures: string[] = [];
    let bytes = 0;
    SCENES.forEach((s, i) => {
      const frames = drawnFrames(replies[i]!, counts[i]!, s.name);
      const recording = encodeApng(frames.map((f) => decodePng(readPng(out, f['final'], `${s.name}: a frame`))), s.fps);
      const name = `${s.name}.apng`;
      writeFileSync(join(keep, name), recording);
      recordings[name] = sha256(recording);
      bytes += recording.length;
      const readings = readingsOf(s, pictures(out, frames, s.name), states[i]!);
      failures.push(...readings.flatMap((r) => frameFailures(s, r)));
      console.log(`${ID}: ${join(keep, name)} ${recordings[name]}\n${summary(s, readings)}`);
    });
    none(failures, 'every frame shows the car, whole and clear of what is behind it, over the floor\'s lines');
    expect(bytes, 'the three recordings\' bytes together').toBeLessThan(MOST_BYTES);

    expect(recordedCall(recordings), 'the recorded taste call').toBe('looks_right');
  }, TIMEOUT);
});
