import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, encodeApng } from '../419/helpers.ts';
import { inconclusive, isObject, rotate, sceneBake, useTemp } from '../251/helpers.ts';
import { LOOK, cleanBuilds, forGpu, gpu, readPng, sha256 } from '../524/helpers.ts';
import { kartStates, vehicleStates, wheelsOf, type Pose } from '../5985/engine/helpers.ts';
import { TIMEOUT, arr, ask, lapFailures, leanOf, none, obj, prebuildTheRide, show, type JsonObject } from '../5986/laps/helpers.ts';
import { BIKE, FRONT, REAR, STEP_RATE } from '../5986/laps/bike.ts';
import { AC, driverLaps } from './laps.ts';
import { FALL, FIRST_FRAME, SCENE_WORLD, SIZE, WHEELIE, bends, isBike, sceneOf, sunkParts, type Placed, type Scene } from './scenes.ts';

prebuildTheRide();
cleanBuilds();
const temp = useTemp();

const ID = AC[7];
const LEAST_SHARE = 0.01;

interface Baked { places: Record<string, Placed[]>; states: Pose[]; vehicles: JsonObject[] }
const HAPPENS: Record<string, (b: Baked) => string[]> = {
  bends: ({ states }) => (['top', 'bottom'] as const).flatMap((bend) => {
    const inBend = states.filter((s) => (bend === 'top' ? s.pos[2] > 50 : s.pos[2] < -5));
    return inBend.some((s) => Math.abs(leanOf(s.rot)) > 20) ? [] : [`bends: the bike never leans 20° in the ${bend} bend`];
  }),
  wheelie: ({ states, vehicles }) => {
    const wheels = vehicles.map((v, k) => wheelsOf(v, `step ${k}`));
    const lifted = wheels.filter((w) => w[FRONT]!['touching'] === false && w[REAR]!['touching'] === true).length;
    const over = states.findIndex((s) => rotate(s.rot, [0, 1, 0])[1] <= 0);
    return [
      ...(lifted >= STEP_RATE / 4 ? [] : [`wheelie: the bike rides on its rear wheel alone for ${lifted} steps, not ${STEP_RATE / 4}`]),
      ...(over < 0 ? [] : [`wheelie: the bike goes over at step ${over}`]),
      ...(Object.values(wheels[wheels.length - 1]!).every((w) => w['touching'] === true) ? [] : ['wheelie: the bike doesn\'t end on both its wheels']),
    ];
  },
  'fall-at-rest': ({ states }) => (Math.abs(leanOf(states[states.length - 1]!.rot)) > 45 ? [] : [`fall-at-rest: the bike ends at a lean of ${leanOf(states[states.length - 1]!.rot)}°, not on its side`]),
};

function bikeShare(out: string, frame: JsonObject, what: string): number {
  const ids = decodePng(readPng(out, frame['ids'], what));
  const bike = new Set(Object.entries(obj(frame['picks'], `${what}: picks`)).filter(([, id]) => isBike(String(id))).map(([pick]) => Number(pick)));
  let n = 0;
  for (let o = 0; o < ids.rgba.length; o += 4) if (bike.has((ids.rgba[o]! + ids.rgba[o + 1]! * 256 + ids.rgba[o + 2]! * 65_536 + ids.rgba[o + 3]! * 16_777_216) >>> 0)) n++;
  return n / (ids.width * ids.height);
}

function recordedCall(recordings: Record<string, string>): string {
  const files = Object.entries(recordings).map(([name, sha]) => `${name} ${sha}`).join(', ');
  const path = process.env['DEEPBUILD_TASTE_5986'];
  if (!path || !existsSync(path)) inconclusive(`no taste call is recorded on these recordings (${files}); show them and record the call in a file named by DEEPBUILD_TASTE_5986`);
  const record = obj(JSON.parse(readFileSync(path, 'utf8')) as JsonObject, 'the taste record');
  expect(record['criterion'], 'the taste record: criterion').toBe(ID);
  expect(['looks_right', 'looks_wrong'], 'the taste record: verdict').toContain(record['verdict']);
  expect(String(record['who'] ?? '').trim(), 'the taste record says who made the call').not.toBe('');
  expect(Date.parse(String(record['when'])), 'the taste record: when is a time').not.toBeNaN();
  const maker = obj(record['maker'], 'the taste record: maker');
  const agent = isObject(maker['agent']) && 'model' in maker['agent'] && 'session' in maker['agent'];
  expect(Object.keys(maker).length === 1 && (typeof maker['person'] === 'string' || agent), `the taste record: maker is one person or one agent {model, session}: ${show(maker)}`).toBe(true);
  const named = obj(record['recordings'], 'the taste record: recordings');
  if (Object.keys(named).length !== Object.keys(recordings).length || Object.entries(recordings).some(([name, sha]) => named[name] !== sha)) inconclusive(`the taste call at ${path} was made on other recordings (${show(named)}) than this run's (${files})`);
  return String(record['verdict']);
}

describe(`${ID} one taste call on a recording of the bike through the oval's bends, the wheelie and the fall at rest`, () => {
  it(`${ID} the three recordings are the renderer's own frames of the driver's first lap, a wheelie that ends on both wheels and a fall at rest, and the recorded taste call says they look right`, async () => {
    const laps = await driverLaps('balanced');
    none(lapFailures(laps), 'the driver\'s three laps on the bike');
    const scenes: Scene[] = [bends(laps.world, laps.track), WHEELIE, FALL];
    const bakes = ask(scenes.map((s) => sceneBake(sceneOf(s, null), SCENE_WORLD, s.span * STEP_RATE, { track: s.track, frame_rate: `${STEP_RATE}/1`, read: [BIKE] })));
    const baked = scenes.map((s, i): Baked => {
      expect(bakes[i]!['ok'], `the ${s.name} scene's world is baked, not refused: ${show(bakes[i])}`).toBe(true);
      const drawn = obj(obj(bakes[i]!['outputs'], `${s.name}: outputs`)['series'], `${s.name}: outputs.series`);
      const places = Object.fromEntries(['hull', `hub_${FRONT}`, `hub_${REAR}`].map((id) => [id, arr(drawn[id], `${s.name}: outputs.series.${id}`) as unknown as Placed[]]));
      return { places, states: kartStates(bakes[i]!, s.span * STEP_RATE + 1, s.name), vehicles: vehicleStates(bakes[i]!, s.span * STEP_RATE + 1, s.name) };
    });
    none(scenes.flatMap((s, i) => HAPPENS[s.name]!(baked[i]!)), 'each recording\'s bake holds what the recording is for');
    none(scenes.flatMap((s, i) => sunkParts(s.name, sceneOf(s, null), baked[i]!.places)), 'the floor holds up every part of the bike that is drawn');
    if (process.platform !== 'darwin') inconclusive(`the renderer draws its frames on macOS's Metal device; this is ${process.platform}`);

    const out = temp();
    const replies = gpu(out, scenes.map((s, i) => {
      const doc = join(out, `${s.name}.json`);
      writeFileSync(doc, JSON.stringify(forGpu(sceneOf(s, baked[i]!.states), `${s.name}-5986`)));
      return { call: 'view3d', look: LOOK, doc, size: SIZE, fps: s.fps, from: FIRST_FRAME, frames: s.span * s.fps - 1, capture: 'every', targets: ['final', 'ids'], tracks: { [SCENE_WORLD]: s.track } };
    }));
    const keep = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), 'deep-5986-taste');
    mkdirSync(keep, { recursive: true });
    const failures: string[] = [];
    const recordings = Object.fromEntries(scenes.map((s, i) => {
      const reply = replies[i]!;
      if (reply['code'] === 'unsupported_platform') inconclusive(`${s.name}: view3d reports unsupported_platform`);
      expect(reply['code'], `${s.name} is drawn, not refused: ${show(reply)}`).toBeUndefined();
      const frames = arr(reply['frames'], `${s.name}: frames`).map((f, j) => obj(f, `${s.name}: frames[${j}]`));
      expect(frames.length, `${s.name} holds a frame for each of its ${s.span} s at ${s.fps} fps`).toBe(s.span * s.fps - 1);
      for (const f of frames) {
        const share = bikeShare(out, f, `${s.name}: frame ${String(f['frame'])}`);
        if (share < LEAST_SHARE) failures.push(`${s.name}: frame ${String(f['frame'])} shows the bike on ${(100 * share).toFixed(2)}% of its pixels`);
      }
      const recording = encodeApng(frames.map((f) => decodePng(readPng(out, f['final'], `${s.name}: a frame`))), s.fps);
      const name = `${s.name}.apng`;
      writeFileSync(join(keep, name), recording);
      console.log(`${ID}: for the taste call: ${join(keep, name)} ${sha256(recording)}`);
      return [name, sha256(recording)];
    }));
    none(failures, 'every frame shows the bike');
    expect(recordedCall(recordings), 'the recorded taste call').toBe('looks_right');
  }, 4 * TIMEOUT);
});
