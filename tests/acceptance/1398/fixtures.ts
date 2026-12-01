import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { JsonObject, JsonValue } from './judges.ts';

export const SESSION = 'sess-alpha';
const WORLD: JsonObject = {
  sessions: { [SESSION]: { thread: 'thread-alpha', name: 'An agent session: the fallback list', process: { pid: 4100, start: 1_000 } } },
  processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 }],
  panels: { main: { rect: [0, 0, 1280, 720] } },
};
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const docId = (n: number): string => ulid('01JB1398D', n);

export const FRAME: [number, number] = [320, 180];
export const HD: [number, number] = [1920, 1080];
export const FLICKS = 705_600_000;
export const FPS = 60;
const FRAME_FLICKS = FLICKS / FPS;
const SAMPLE_RATE = 48_000;

type V3 = [number, number, number];
const item = (id: string, kind: string, k: number, rest: JsonObject): JsonObject => ({ id, kind, name: id, order: `a${String(k).padStart(4, '0')}`, ...rest });
const box = (id: string, k: number, size: V3, pos: V3, material?: string): JsonObject =>
  item(id, 'mark.box@1', k, { params: { size }, at: { pos }, ...(material ? { material } : {}) });

function yard(shadow: boolean): JsonObject {
  return {
    cam: item('cam', 'camera@1', 0, { params: { projection: 'perspective', position: [2.6, 1.8, 3.4], target: [0, 0.2, 0], fov: 45, near: 0.1, far: 50 } }),
    sun: item('sun', 'light.sun@1', 1, { params: { illuminance: 3, color: [1, 1, 1], shadow }, at: { rot: [-50, 30, 0] } }),
    red: item('red', 'material@1', 2, { params: { base_color: [0.8, 0.05, 0.05, 1] } }),
    slab: box('slab', 3, [2, 0.1, 2], [0, 0.05, 0]),
    crate: box('crate', 4, [0.4, 0.3, 0.2], [0.5, 0.45, 0.3], 'red'),
  };
}

export function sceneDoc(o: { shadow: boolean }): JsonObject {
  return {
    format: 1, profile: 'scene', title: o.shadow ? 'A red crate over a slab, in the sun' : 'A red crate over a slab',
    description: `A red crate held over a slab under a sun that casts ${o.shadow ? 'its shadow on the slab' : 'no shadow'}: a #1398 acceptance fixture.`,
    size: [...FRAME], requires: { modules: { scene3d: '^1' } }, camera: 'cam', items: yard(o.shadow),
  };
}

function circle(frames: number, radius: number, phase: number, f: (a: number) => number): JsonObject {
  const keys: JsonObject = {};
  for (let i = 0; i <= frames; i++) keys[`k${String(i).padStart(5, '0')}`] = { t: i * FRAME_FLICKS, value: Number((radius * f((2 * Math.PI * i) / 600 + phase)).toFixed(6)), interp: 'linear' };
  return keys;
}

export function filmDoc(frames: number, o: { shadow: boolean }): JsonObject {
  return {
    format: 1, profile: 'film', title: o.shadow ? 'A red crate over a slab, circled in the sun' : 'A red crate over a slab, circled',
    description: `The camera circles a red crate held over a slab, moving every frame, under a sun that casts ${o.shadow ? 'its shadow on the slab' : 'no shadow'}: a #1398 acceptance fixture.`,
    size: [...FRAME], budget: { class: 'export' }, requires: { modules: { scene3d: '^1' } }, camera: 'cam',
    transport: { span: frames * FRAME_FLICKS, frame_rate: [FPS, 1] }, items: yard(o.shadow),
    channels: {
      cam_x: { target: 'items/cam/params/position/0', type: 'f32', keys: circle(frames, 4.3, 0.92, Math.cos) },
      cam_z: { target: 'items/cam/params/position/2', type: 'f32', keys: circle(frames, 4.3, 0.92, Math.sin) },
    },
  };
}

export const ORBIT = { frames: 600, seconds: 10 } as const;
export function floatWav(channels: Float32Array[], rate: number): Buffer {
  const count = channels.length;
  const frames = channels[0]!.length;
  const data = frames * count * 4;
  const b = Buffer.alloc(44 + data);
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(36 + data, 4); b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii'); b.writeUInt32LE(16, 16); b.writeUInt16LE(3, 20); b.writeUInt16LE(count, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * count * 4, 28); b.writeUInt16LE(count * 4, 32); b.writeUInt16LE(32, 34);
  b.write('data', 36, 'ascii'); b.writeUInt32LE(data, 40);
  let at = 44;
  for (let i = 0; i < frames; i++) for (const c of channels) { b.writeFloatLE(c[i]!, at); at += 4; }
  return b;
}
export function toneWav(seconds: number): Buffer {
  const samples = seconds * SAMPLE_RATE;
  const [left, right] = [new Float32Array(samples), new Float32Array(samples)];
  for (let i = 0; i < samples; i++) {
    left[i] = 0.2 * Math.sin((2 * Math.PI * 440 * i) / SAMPLE_RATE);
    right[i] = 0.15 * Math.sin((2 * Math.PI * 660 * i) / SAMPLE_RATE);
  }
  return floatWav([left, right], SAMPLE_RATE);
}
const CC0: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made at test time by the #1398 acceptance tests.' };
const soundOf = (sha: string, seconds: number): { assets: JsonObject; strips: JsonObject } =>
  ({ assets: { sound: { sha256: sha, license: CC0 } }, strips: { sound: { track: 1, src: sha, start: 0, in: 0, out: seconds * FLICKS, rate: 1 } } });

const role = (id: string, k: number, size: V3, pos: V3, fill: string): JsonObject =>
  item(id, 'mark.box@1', k, { params: { size, paint: { fill: { role: fill } } }, at: { pos } });

export function orbitFilm(toneSha: string): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'cam', order: 'a0cam', params: { projection: 'perspective', position: [9, 3, 0], target: [0, 0.9, 0], fov: 40 } },
    role('floor', 1, [12, 0.1, 12], [0, -0.05, 0], 'muted'), role('post', 2, [0.4, 3, 0.4], [3.4, 1.5, 1.2], 'accent'),
  ];
  let k = 3;
  for (let x = -1; x <= 1; x++) for (let y = 0; y < 3; y++) for (let z = -1; z <= 1; z++) {
    items.push(role(`b${x + 1}${y}${z + 1}`, k++, [0.7, 0.7, 0.7], [x * 1.1, 0.4 + y * 1.1, z * 1.1], ['ink', 'accent', 'muted'][(x + 2 * y + 3 * z + 9) % 3]!));
  }
  const sound = soundOf(toneSha, ORBIT.seconds);
  return {
    format: 1, profile: 'film', title: 'The speed fixture set: the orbit',
    description: 'A 10 s 3D orbit at 1080p60: the camera circles 27 boxes and a post once, moving every frame.',
    size: [...HD], camera: 'cam', budget: { class: 'export' }, requires: { modules: { scene3d: '^1' } },
    transport: { span: ORBIT.frames * FRAME_FLICKS, frame_rate: [FPS, 1], sample_rate: SAMPLE_RATE },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    channels: {
      cam_x: { target: 'items/cam/params/position/0', type: 'f32', keys: circle(ORBIT.frames, 9, 0, Math.cos) },
      cam_z: { target: 'items/cam/params/position/2', type: 'f32', keys: circle(ORBIT.frames, 9, 0, Math.sin) },
    },
    assets: sound.assets, strips: sound.strips,
  };
}

export function smallSoundFilm(toneSha: string, frames: number): JsonObject {
  const sound = soundOf(toneSha, frames / FPS);
  return { ...filmDoc(frames, { shadow: true }), transport: { span: frames * FRAME_FLICKS, frame_rate: [FPS, 1], sample_rate: SAMPLE_RATE }, assets: sound.assets, strips: sound.strips };
}

export type ShowPlanted = 'fallback_never_recorded' | 'fallback_list_cleared_before_finish' | 'fallback_list_process_wide' | 'encode_fallback_never_recorded';
export type GpuPlanted = 'lane_reads_device_type_only';
export interface ScenarioExtra { planted?: ShowPlanted; job_tools?: JsonObject[]; fault?: JsonObject }
export function scenarioOf(evidence: string, docs: readonly string[], calls: JsonObject[], extra: ScenarioExtra = {}): JsonObject {
  return {
    evidence, ...WORLD, docs: Object.fromEntries(docs.map((d) => [d, { panel: 'main' }])), claims: {},
    ...(extra.planted ? { planted: extra.planted } : {}), ...(extra.job_tools ? { job_tools: extra.job_tools } : {}), ...(extra.fault ? { fault: extra.fault } : {}),
    calls,
  };
}

export const show = (doc: string, document: JsonObject, size: [number, number] = FRAME): JsonObject =>
  ({ call: 'deep_show', session: SESSION, doc, document, t: '0s', size: [...size], include: ['issues', 'pixels'] });
export const present = (doc: string, document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] });
export const PNG_SEQ: JsonObject = { video: { codec: 'png_seq' } };
export const H264_AAC: JsonObject = { video: { codec: 'h264' }, audio: { codec: 'aac' } };
export const DRAFT: JsonObject = { purpose: 'draft' };
export const exportCall = (doc: string, out: string, extra: JsonObject = PNG_SEQ, size: [number, number] = FRAME): JsonObject =>
  ({ call: 'export', doc, out, size: [...size], ...extra });
export const pinned = (tool: string): JsonObject => ({ tool, brief: { tools: [tool] } });
export const receiptCall = (out: string): JsonObject => ({ call: 'receipt', out });
export const qualifyCall = (tool: string): JsonObject => ({ call: 'encode_qualify', tool });

export const HARDWARE_TOOL = 'videotoolbox@1.0.0';
export const surfaceAttachFails = (tool: string): JsonObject => ({ surface_attach_fails: tool });

const TOOL_PROGRAM = fileURLToPath(new URL('./fixtures/encode-tool.mjs', import.meta.url));
export interface SuiteTool { id: string; codecs: string[]; containers: string[]; input: 'surface' | 'memory'; plan: string[] }
export const SUITE = {
  surface: { id: 'suite-surface@1.0.0', codecs: ['png_seq'], containers: ['png'], input: 'surface', plan: ['frames'] },
  memory: { id: 'suite-memory@1.0.0', codecs: ['png_seq'], containers: ['png'], input: 'memory', plan: ['frames'] },
} as const satisfies Record<string, SuiteTool>;
export const FAILS_AT = 5;
export const failingTool = (handedLog: string): SuiteTool =>
  ({ id: 'suite-fails-partway@1.0.0', codecs: ['png_seq'], containers: ['png'], input: 'surface', plan: ['fails_at', String(FAILS_AT), handedLog] });
export const softwareH264 = (deepShow: string): SuiteTool =>
  ({ id: 'suite-software-h264@1.0.0', codecs: ['h264'], containers: ['mp4'], input: 'memory', plan: ['relay', deepShow] });
export function jobTool(tool: SuiteTool, cwd: string): JsonObject {
  return {
    kind: 'encode', tool: tool.id, plugin: 'test/encode-1398', codecs: [...tool.codecs], containers: [...tool.containers], hardware: false, input: tool.input,
    frame_delay: 0, argv: [process.execPath, TOOL_PROGRAM, ...tool.plan], cwd,
  };
}

export const PARAVIRTUAL = 'Apple Paravirtual device';
export const paravirtualAdapters = (features: string[]): JsonObject =>
  ({ adapters: [{ name: PARAVIRTUAL, type: 'integrated_gpu', vendor: 4203, device: 0, driver: 'paravirtual 1.0', memory: 8 * 1024 ** 3, features }] });

export const gpuLook = (): JsonObject => JSON.parse(readFileSync(new URL('./fixtures/look.json', import.meta.url), 'utf8')) as JsonObject;
const lit = (id: string, order: string, size: V3, pos: V3, fill: string): JsonObject =>
  ({ id, kind: 'mark.box@1', name: id, order, layer: 'main', params: { size, paint: { fill: { role: fill } } }, at: { pos } });
export function gpuScene(): JsonObject {
  return {
    format: 1, id: 'baseline-1398', profile: 'scene', title: 'A lamp and two boxes in the sun',
    description: 'A lamp box, a block and a crate on a floor under a sun that casts their shadows: the frame a #1398 acceptance test blesses as a baseline.',
    size: [480, 360], camera: 'cam', transport: { span: '2s' }, requires: { modules: { scene3d: '^1', effects: '^1' } },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', layer: 'main', params: { projection: 'perspective', target: [0, 0.4, 0], orbit: { azimuth: 30, elevation: 25, distance: 7 }, fov: 40, near: 0.1 } },
      floor: lit('floor', 'a1', [12, 0.1, 12], [0, -0.05, 0], 'floor'),
      lamp: lit('lamp', 'a2', [1, 1, 1], [0, 0.5, 0], 'lamp'),
      block: lit('block', 'a3', [0.6, 0.6, 0.6], [-1.6, 0.3, 0.8], 'block'),
      crate: lit('crate', 'a4', [0.7, 0.7, 0.7], [1.4, 0.35, -0.6], 'crate'),
      sun: { id: 'sun', kind: 'light.sun@1', name: 'Sun', order: 'a9', layer: 'main', params: { illuminance: Math.PI, shadow: true, angle: 0.53 }, at: { rot: [-55, -40, 0] } },
    },
  };
}
export const GPU_SIZE: [number, number] = [480, 360];
export const view3dOf = (doc: string): JsonObject => ({ doc, look: gpuLook(), size: [...GPU_SIZE] });
export interface Waiver { reason: string; ends?: string }
export function blessCall(store: string, fixture: string, view3d: JsonObject, today: string, waiver?: Waiver): JsonObject {
  const bless: JsonObject = { fixture, view3d, ...(waiver ? { waiver: waiver as unknown as JsonValue } : {}) };
  return { call: 'decide', store, via: 'you', today, decision: { bless } };
}
export const goldenCall = (store: string, fixture: string, view3d: JsonObject, today: string): JsonObject => ({ call: 'golden', store, fixture, view3d, today });
