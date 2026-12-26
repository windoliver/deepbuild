import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOOK, apng, cleanBuilds, forGpu, gpu, readPng, sha256 } from '../../524/helpers.ts';
import {
  AC, BODY, COM_HEIGHT, HALF, RADIUS, RATE, TIMEOUT, WHEELS, arr, ask, brake, car, carWorld, handbrake, inconclusive, num, obj, prebuild, refusal,
  sceneBake, steer, useTemp, type JsonObject, type V3,
} from './helpers.ts';

prebuild(['shipped']);
cleanBuilds();
const temp = useTemp();

const ID = AC[8];
const FPS = 30;
const REC: [number, number] = [320, 180];
const REC_FPS = 15;

function sceneOf(title: string, span: number, w: JsonObject, camera: { position: V3; target: V3 }): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', ...camera, fov: 50, near: 0.1, far: 400 } },
    floor: { kind: 'mark.box@1', params: { size: [400, 0.2, 400] }, at: { pos: [0, -0.1, 0] } },
    body: { kind: 'mark.box@1', params: { size: HALF.map((h) => 2 * h) } },
  };
  const outputs: JsonObject = { body: { from: BODY, read: 'pose', to: 'items/body/at' } };
  for (const n of WHEELS) {
    items[`hub_${n}`] = { kind: 'mark.box@1', params: { size: [0.04, 0.04, 0.04] } };
    items[`tyre_${n}`] = { kind: 'mark.cylinder@1', parent: `hub_${n}`, params: { size: [2 * RADIUS, 0.25, 2 * RADIUS] }, at: { rot: [0, 0, 90] } };
    outputs[`hub_${n}`] = { from: `${BODY}#${n}`, read: 'pose', to: `items/hub_${n}/at` };
  }
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([id, item], i) => { withIds[id] = { id, name: id, order: `a${String(i).padStart(3, '0')}`, ...item }; });
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #5985 acceptance fixture.`, size: REC, camera: 'cam',
    transport: { span: `${span}s`, frame_rate: [FPS, 1] }, requires: { modules: { scene3d: '^1' } },
    worlds: { lab: { ...w, outputs } }, items: withIds,
  };
}

const SCENES: { name: string; span: number; track: JsonObject[]; doc: JsonObject }[] = [
  {
    name: 'handbrake-turn', span: 4, track: [steer(60, 5), handbrake(60, 20000)],
    doc: sceneOf('Handbrake turn from 20 m/s', 4, carWorld(car({ pos: [0, COM_HEIGHT, -20], velocity: [0, 0, 20], engine: false }), { engine: false }), { position: [0, 45, 5], target: [0, 0, 5] }),
  },
  {
    name: 'lockup', span: 4, track: [brake(60, 20000)],
    doc: sceneOf('Lockup from 20 m/s', 4, carWorld(car({ pos: [0, COM_HEIGHT, -15], velocity: [0, 0, 20], engine: false }), { engine: false }), { position: [18, 10, 3], target: [0, 0, 3] }),
  },
  {
    name: 'ice-lockup', span: 14, track: [brake(60, 20000)],
    doc: sceneOf('Lockup from 10 m/s on the ice floor', 14, carWorld(car({ pos: [0, COM_HEIGHT, -40], velocity: [0, 0, 10], engine: false }), { engine: false, floorFriction: 0.1 }), { position: [40, 35, -5], target: [0, 0, -5] }),
  },
];

describe(`${ID} one taste call on the renderer's own recordings of the handbrake turn, the lockup and the lockup on the ice floor`, () => {
  it(`${ID} the three recordings, from the renderer's own frames, and the recorded taste call says they look right`, () => {
    const bakes = ask(SCENES.map((s) => sceneBake(s.doc, 'lab', s.span * RATE, { track: s.track, frame_rate: '120/1', read: [BODY] })));
    bakes.forEach((b, i) => expect(refusal(b, `the ${SCENES[i]!.name} scene's world`)).toBe(''));
    if (process.platform !== 'darwin') inconclusive(`the renderer draws its frames on macOS's Metal device; this is ${process.platform}`);
    const out = temp();
    const calls: JsonObject[] = SCENES.map((s) => {
      const doc = join(out, `${s.name}.json`);
      writeFileSync(doc, JSON.stringify(forGpu(s.doc, `${s.name}-5985`)));
      return { call: 'view3d', look: LOOK, doc, size: REC, fps: REC_FPS, from: 0, frames: s.span * REC_FPS, capture: 'every', targets: ['final'], tracks: { lab: s.track } };
    });
    const replies = gpu(out, calls);
    const keep = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), 'deep-5985-taste');
    mkdirSync(keep, { recursive: true });
    const recordings = SCENES.map((s, i) => {
      const reply = replies[i]!;
      if (reply['code'] === 'unsupported_platform') inconclusive(`${s.name}: view3d reports unsupported_platform`);
      expect(reply['code'], `${s.name} is drawn, not refused: ${JSON.stringify(reply).slice(0, 800)}`).toBeUndefined();
      const frames = arr(reply['frames'], `${s.name}: frames`).map((f, j) => obj(f, `${s.name}: frames[${j}]`));
      expect(frames.map((f) => num(f['frame'], 'a recording frame')), `${s.name}: the recording holds frames 0 to ${s.span * REC_FPS - 1}`).toEqual(Array.from({ length: s.span * REC_FPS }, (_, j) => j));
      const anim = apng(frames.map((f) => readPng(out, f['final'], `${s.name}: frame ${String(f['frame'])}`)), REC_FPS, `${s.name}: the recording`);
      const file = join(keep, `${s.name}-${sha256(anim)}.apng`);
      writeFileSync(file, anim);
      console.log(`for the taste call: ${file}`);
      return sha256(anim);
    });
    const path = process.env['DEEPBUILD_TASTE_5985'];
    if (!path || !existsSync(path)) inconclusive(`no taste call is recorded on these recordings (${recordings.join(', ')}); record yours in a file named by DEEPBUILD_TASTE_5985`);
    const record = JSON.parse(readFileSync(path, 'utf8')) as { criterion?: string; by?: string; recordings?: string[]; call?: string };
    const same = JSON.stringify([...(record.recordings ?? [])].sort()) === JSON.stringify([...recordings].sort());
    if (record.criterion !== ID || record.by !== 'you' || !same) inconclusive(`the recorded taste call at ${path} isn't yours on these recordings (${recordings.join(', ')})`);
    expect(record.call, 'your taste call').toBe('looks_right');
  }, 4 * TIMEOUT);
});
