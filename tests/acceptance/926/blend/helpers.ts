import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { REPO, isObject, leasedBuild, sha256 } from '../../526/gpu/helpers.ts';
import {
  ITEM, LICENSE, readAll, view3d, worldOf, worldPath, writeAsset, writeDoc, type File, type Frame, type JsonObject, type JsonValue, type Reading,
} from '../../527/placements/helpers.ts';
import { BONES, CLIP, CLIPS, type ClipName } from './rig.ts';

export {
  contactIssues, contactsRows, failsNaming, localOf, maxGap, missingFrames, none, putEvidence, refusedBefore, requireMetal, runShow, shown, tilde, useBin, useDir,
  worldOf, worldPath, writeAsset,
} from '../../527/placements/helpers.ts';
export type { File, Frame, JsonObject, JsonValue, Reading };
export { isObject, ITEM };

export const AC = {
  4: 'AC4 #926.973a7733',
  5: 'AC5 #926.5ec3ca88',
  6: 'AC6 #926.42b7de39',
  7: 'AC7 #926.6d06361b',
  8: 'AC8 #926.dc10a9c8',
} as const;
export const TIMEOUT = 7_200_000;
export const FLICKS = 705_600_000;
export const STEP_RATE = 60;
export const LOGIC = 'pace';
export const RECIPE = 'moving';

export interface Program { name: string; bytes: Buffer; sha: string }
const WAT_DIR = join(REPO, 'tests', 'acceptance', '544', 'wat');
const WAT_TARGET = join(resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target'), 'acceptance-926-blend-wat');
let assembler = '';
function assemblerBin(): string {
  if (assembler) return assembler;
  const error = leasedBuild(['--manifest-path', join(WAT_DIR, 'Cargo.toml')], WAT_DIR, WAT_TARGET);
  if (error) throw Error(`BLOCKED: #544's assembler did not build: ${error}`);
  assembler = join(WAT_TARGET, 'debug', 'acceptance-544-wat');
  return assembler;
}
function assemble(name: string, text: string): Program {
  const dir = mkdtempSync(join(tmpdir(), 'deep-926-wat-'));
  try {
    const file = join(dir, `${name}.wat`);
    writeFileSync(file, text);
    const run = spawnSync(assemblerBin(), [dir, file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (run.status !== 0) throw Error(`the assembler refused ${name}: ${(run.stderr ?? '').slice(-2000)}`);
    const bytes = readFileSync(join(dir, `${name}.wasm`));
    return { name, bytes, sha: sha256(bytes) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const WRITES_AT = 4096;
const TABLE_AT = 8192;
const escapedBytes = (b: Buffer): string => [...b].map((x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
export type Point = [number, number];

export function paceProgram(name: string, perStep: readonly Point[], phasePerStep: number): Program {
  const table = Buffer.alloc(16 * perStep.length);
  perStep.forEach(([x, y], k) => { table.writeDoubleLE(x, 16 * k); table.writeDoubleLE(y, 16 * k + 8); });
  const pages = Math.ceil((TABLE_AT + table.length) / 65_536);
  const last = perStep.length - 1;
  return assemble(name, `
(module
  (memory (export "memory") ${pages} ${pages})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (data (i32.const ${TABLE_AT}) "${escapedBytes(table)}")
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $at i32)
    (local.set $at (i32.add (i32.const ${TABLE_AT}) (i32.shl
      (i32.wrap_i64 (select (local.get $k) (i64.const ${last}) (i64.lt_s (local.get $k) (i64.const ${last}))))
      (i32.const 4))))
    (f64.store (i32.const ${WRITES_AT}) (f64.load (local.get $at)))
    (f64.store (i32.const ${WRITES_AT + 8}) (f64.load (i32.add (local.get $at) (i32.const 8))))
    (f64.store (i32.const ${WRITES_AT + 16}) (f64.mul (f64.convert_i64_s (local.get $k)) (f64.const ${phasePerStep})))))`);
}

export const HOLD = 4;
export const HELD_FPS = STEP_RATE / HOLD;
export const heldSteps = (points: readonly Point[]): Point[] =>
  Array.from({ length: HOLD * (points.length + 1) }, (_, k) => points[Math.min(points.length - 1, Math.floor((k + 2) / HOLD))]!);

export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}
export const pointName = ([x, y]: Point): string => `(${x}, ${y})`;

const LAYER = 'alpha-main';
export interface BlendScene { title: string; span: string; fps: number; rig: string; program: Program }
export function blendDoc(s: BlendScene, form: 'stored' | 'agent'): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [4, 3, 6], target: [0, 0.5, 1], fov: 50, near: 0.1, far: 200 } },
    sky: { kind: 'sky@1', params: { top: [0.3, 0.4, 0.7, 1], low: [0.7, 0.7, 0.7, 1], ambient_top: [0.3, 0.3, 0.3], ambient_low: [0.1, 0.1, 0.1] } },
    [LOGIC]: {
      kind: 'logic@1',
      params: {
        program: s.program.sha, step_rate: STEP_RATE, reads: [],
        writes: Object.fromEntries(['x', 'y', 'phase'].map((n) => [n, { type: 'f64', count: 1, interpolate: 'linear' }])),
      },
    },
    [ITEM]: { kind: 'mesh.asset@1', params: { sha256: s.rig, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
  };
  const stored: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => {
    stored[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...(form === 'stored' ? { layer: LAYER } : {}), ...item };
  });
  return {
    format: 1, profile: 'scene', title: s.title, description: `${s.title}: a #926 acceptance fixture.`, size: [320, 240], camera: 'cam', seed: 926,
    requires: { modules: { scene3d: '^1', logic: '^1' } },
    ...(form === 'stored' ? { layers: { [LAYER]: { writer: 'agent:thread-alpha', title: 'Claude Code: the loop', order: 'a0' } } } : {}),
    transport: { span: s.span, frame_rate: [s.fps, 1] },
    assets: { rig: { sha256: s.rig, kind: 'mesh', license: LICENSE }, pace_program: { sha256: s.program.sha, license: LICENSE } },
    clips: Object.fromEntries(CLIPS.map((c) => [c, { from_asset: { asset: 'rig', animation: c } }])),
    placements: {
      [RECIPE]: {
        recipe: { blend2: { by: [`${LOGIC}.x`, `${LOGIC}.y`], clips: CLIPS.map((clip) => ({ clip, at: CLIP[clip].at })) } },
        slots: { item: ITEM }, phase: `${LOGIC}.phase`,
      },
    },
    items: stored,
  };
}

export interface Drawn { rig: File; program: File; doc: string }
export function drawnScene(dir: string, glb: Buffer, s: Omit<BlendScene, 'rig'>): Drawn {
  const rig = writeAsset(dir, glb);
  const program = writeAsset(dir, s.program.bytes);
  return { rig, program, doc: writeDoc(dir, `blend-${s.program.name}`, blendDoc({ ...s, rig: rig.sha }, 'stored')) };
}
export const boneCall = (d: Drawn, frames: number, fps: number, seeks?: [number, number][], from = 0): JsonObject =>
  view3d({ doc: d.doc, files: [d.rig, d.program], evaluate: BONES.map(worldPath), frames, fps, from, ...(seeks ? { seeks } : {}) });
export const drawBones = (gpu: string, dir: string, calls: JsonObject[], planted?: string): Reading[] => readAll(gpu, dir, calls, planted);

export type Influences = Record<ClipName, number>;
export function influencesOf(f: Frame): Influences | string {
  const hips = worldOf(f, 'hips');
  const gauges = { gauge_a: worldOf(f, 'gauge_a'), gauge_b: worldOf(f, 'gauge_b') };
  if (!hips || !gauges.gauge_a || !gauges.gauge_b) return `frame ${f.frame} holds no 16-number world for walker#hips, walker#gauge_a and walker#gauge_b`;
  const local = (g: 'gauge_a' | 'gauge_b'): number[] => [0, 1, 2].map((k) => gauges[g]![12 + k]! - hips[12 + k]!);
  const read = { gauge_a: local('gauge_a'), gauge_b: local('gauge_b') };
  return Object.fromEntries(CLIPS.map((c) => [c, read[CLIP[c].read[0]][CLIP[c].read[1]]!])) as Influences;
}
export const shownInfluences = (w: Influences): string => CLIPS.map((c) => `${c} ${w[c]}`).join(', ');

export function influenceRun(gpu: string, dir: string, glb: Buffer, name: string, points: readonly Point[], planted?: string): { at: Point; w: Influences | string }[] {
  const all: Point[] = [[0, 0], ...points];
  const program = paceProgram(name, heldSteps(all), 0);
  const span = `${Math.ceil(all.length / HELD_FPS) + 2}s`;
  const d = drawnScene(dir, glb, { title: `Five clips blended at ${points.length} points`, span, fps: HELD_FPS, program });
  const [r] = drawBones(gpu, dir, [boneCall(d, all.length, HELD_FPS)], planted);
  if (r!.refused) return points.map((at) => ({ at, w: `the blend was refused before a bone was read: ${JSON.stringify(r!.refused).slice(0, 600)}` }));
  const byFrame = new Map(r!.frames.map((f) => [f.frame, f]));
  return points.map((at, k) => {
    const f = byFrame.get(k + 1);
    return { at, w: f ? influencesOf(f) : `frame ${k + 1} is missing` };
  });
}

export const unread = (readings: readonly { at: Point; w: Influences | string }[]): string[] =>
  readings.flatMap(({ at, w }) => (typeof w === 'string' ? [`at ${pointName(at)}: ${w}`] : []));

export function sampleFailures(readings: readonly { at: Point; w: Influences | string }[]): string[] {
  const out: string[] = [];
  for (const { at, w } of readings) {
    const own = CLIPS.find((c) => CLIP[c].at[0] === at[0] && CLIP[c].at[1] === at[1])!;
    if (typeof w === 'string') { out.push(`at the ${own} sample ${pointName(at)}: ${w}`); continue; }
    for (const c of CLIPS) {
      const want = c === own ? 1 : 0;
      if (w[c] !== want) out.push(`at the ${own} sample ${pointName(at)} the ${c} clip's influence reads ${w[c]}, not exactly ${want}`);
    }
  }
  return out;
}

export function rangeFailures(readings: readonly { at: Point; w: Influences | string }[], sumTolerance: number | null): string[] {
  const out: string[] = [];
  for (const { at, w } of readings) {
    if (typeof w === 'string') { out.push(`at ${pointName(at)}: ${w}`); continue; }
    for (const c of CLIPS) if (!(w[c] >= 0 && w[c] <= 1)) out.push(`at ${pointName(at)} the ${c} clip's influence reads ${w[c]}, outside [0, 1]`);
    const sum = CLIPS.reduce((s, c) => s + w[c], 0);
    if (sumTolerance !== null && !(Math.abs(sum - 1) <= sumTolerance)) out.push(`at ${pointName(at)} the influences sum to ${sum}, not 1 within ${sumTolerance}: ${shownInfluences(w)}`);
  }
  return out;
}

export const SESSION = 'sess-926';
export const DOC = '01JB0926D00000000000000001';
export function showScenario(evidence: string, calls: JsonObject[], planted?: string): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-926', name: 'Claude Code: the blend', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } },
    docs: { [DOC]: { panel: 'main' } },
    ...(planted ? { planted } : {}),
    calls,
  };
}
export const showCall = (document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc: DOC, document, include: ['issues'] });
export const evalCall = (t: number): JsonObject => ({ call: 'eval', doc: DOC, t, pixels: false });
export const issuesOf = (reply: JsonObject): JsonObject[] => (Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : []);
export function presentedFailures(reply: JsonObject, what: string): string[] {
  const errors = issuesOf(reply).filter((i) => i['severity'] === 'error');
  return reply['outcome'] === 'presented' && !errors.length ? [] : [`${what} is not presented clean: ${JSON.stringify(reply).slice(0, 2000)}`];
}
