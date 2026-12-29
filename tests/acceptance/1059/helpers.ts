import { isObject } from '../526/gpu/helpers.ts';
import {
  ITEM, LICENSE, aboutX, localOf, readAll, view3d, worldOf, worldPath, writeAsset, writeDoc, type File, type Frame, type JsonObject, type JsonValue, type Reading,
} from '../527/placements/helpers.ts';
import { presentedFailures, showCall, showScenario } from '../926/blend/helpers.ts';
import type { Program } from './programs.ts';
import { ATTACK_SPAN, BONES, CLIPS, type Gauge } from './rig.ts';

export { bitEqual, failsNaming, none, putEvidence, runShow, tilde, useBin, useDir } from '../527/placements/helpers.ts';
export { inconclusive } from '../526/gpu/helpers.ts';
export { presentedFailures, showCall, showScenario };
export type { File, Frame, JsonObject, JsonValue, Reading };
export { isObject, ITEM };

export const AC = {
  1: 'AC1 #1059.c321e6a3',
  2: 'AC2 #1059.118818e5',
  3: 'AC3 #1059.17d9bb1f',
  4: 'AC4 #1059.0966f86e',
  5: 'AC5 #1059.a59d7573',
  6: 'AC6 #1059.d3ba256f',
  7: 'AC7 #1059.d4e3c62b',
} as const;
export const TIMEOUT = 7_200_000;
export const FPS = 60;
export const FADE_STEPS = 12;
export const LOGIC = 'brain';
export const RECIPE = 'moves';
export const STATE_NAMES: Record<number, string> = { 0: 'idle', 1: 'moving', 2: 'jump' };
export const STATE_GAUGE: Record<number, Gauge> = { 0: 'g_idle', 1: 'g_moving', 2: 'g_jump' };
export const STATE_VALUES = [0, 1, 2] as const;

export type Table = 'first' | 'lean';
export interface StatesScene { title: string; seconds: number; rig: string; program: Program; table: Table; oneShot: boolean }

function recipe(table: Table, oneShot: boolean): JsonObject {
  const on = (kind: string): JsonObject => ({ list: `${LOGIC}.occurrences`, kinds: [kind] });
  if (table === 'lean') {
    return {
      item: ITEM, state: `${LOGIC}.state`, from: 0, fade: 0.2,
      states: { lean: { value: 0, clip: 'lean' } },
      one_shots: oneShot ? { nod: { clip: 'nod', on: on('attack'), blend: 'add' } } : {},
    };
  }
  return {
    item: ITEM, state: `${LOGIC}.state`, from: 0, fade: 0.2,
    states: {
      idle: { value: 0, clip: 'idle', set: { visible: false } },
      moving: { value: 1, blend: { by: `${LOGIC}.speed`, points: [{ clip: 'walk', at: 1.4 }, { clip: 'run', at: 2.8 }] }, set: { visible: false } },
      jump: { value: 2, clip: 'jump', loop: false, set: { visible: true } },
    },
    one_shots: oneShot ? { attack: { clip: 'attack', on: on('attack'), blend: 'replace' } } : {},
  };
}

export function statesDoc(s: StatesScene, form: 'stored' | 'agent' = 'stored'): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [3, 2, 5], target: [0, 1, 0], fov: 45, near: 0.1, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [0.3, 0.4, 0.7, 1], low: [0.7, 0.7, 0.7, 1], ambient_top: [0.3, 0.3, 0.3], ambient_low: [0.1, 0.1, 0.1] } },
    [LOGIC]: {
      kind: 'logic@1',
      params: {
        program: s.program.sha, step_rate: FPS, reads: [],
        writes: { speed: { type: 'f64', count: 1, interpolate: 'linear' }, state: { type: 'i32', count: 1 } },
        emits: { attack: { fields: {} } },
      },
    },
    [ITEM]: { kind: 'mesh.asset@1', params: { sha256: s.rig, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
  };
  const stored: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { stored[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...(form === 'stored' ? { layer: 'alpha-main' } : {}), ...item }; });
  return {
    format: 1, profile: 'scene', title: s.title, description: `${s.title}: a #1059 acceptance fixture.`, size: [320, 240], camera: 'cam', seed: 1059,
    requires: { modules: { scene3d: '^1', logic: '^1' } },
    ...(form === 'stored' ? { layers: { 'alpha-main': { writer: 'agent:thread-alpha', title: 'Claude Code: the loop', order: 'a0' } } } : {}),
    transport: { span: `${s.seconds}s`, frame_rate: [FPS, 1] },
    assets: { rig: { sha256: s.rig, kind: 'mesh', license: LICENSE }, brain_program: { sha256: s.program.sha, license: LICENSE } },
    clips: Object.fromEntries(CLIPS.map((c) => [c, { from_asset: { asset: 'rig', animation: c } }])),
    placements: { [RECIPE]: { recipe: { 'anim.states': recipe(s.table, s.oneShot) } } },
    items: stored,
  };
}

export const VISIBLE = `items/${ITEM}/visible`;
export interface Drawn { files: File[]; doc: string }
export function drawnScene(dir: string, glb: Buffer, s: Omit<StatesScene, 'rig'>): Drawn {
  const rig = writeAsset(dir, glb);
  const program = writeAsset(dir, s.program.bytes);
  return { files: [rig, program], doc: writeDoc(dir, `states-${s.program.name}-${s.oneShot ? 'shot' : 'plain'}`, statesDoc({ ...s, rig: rig.sha })) };
}
export const statesCall = (d: Drawn, frames: number, from = 0, seeks?: [number, number][]): JsonObject =>
  view3d({ doc: d.doc, files: d.files, evaluate: [...BONES.map(worldPath), VISIBLE], frames, fps: FPS, from, ...(seeks ? { seeks } : {}) });

export function framesByNumber(r: Reading, what: string): Map<number, Frame> {
  if (r.refused) throw Error(`${what} was refused before a value was read: ${JSON.stringify(r.refused).slice(0, 1500)}`);
  return new Map(r.frames.map((f) => [f.frame, f]));
}
export function playRun(gpu: string, dir: string, calls: JsonObject[]): Map<number, Frame>[] {
  return readAll(gpu, dir, calls).map((r, k) => framesByNumber(r, `view3d call ${k}`));
}

export function gaugeOf(f: Frame, g: Gauge): number | null {
  const hips = worldOf(f, 'hips');
  const at = worldOf(f, g);
  return hips && at ? at[12]! - hips[12]! : null;
}
export type Weights = Record<number, number>;
export function weightsOf(f: Frame): Weights | string {
  const out: Weights = {};
  for (const v of STATE_VALUES) {
    const w = gaugeOf(f, STATE_GAUGE[v]);
    if (w === null) return `frame ${f.frame} holds no 16-number world for ${ITEM}#hips and ${ITEM}#${STATE_GAUGE[v]}`;
    out[v] = w;
  }
  return out;
}
export const spineAboutX = (f: Frame): number | null => {
  const hips = worldOf(f, 'hips');
  const spine = worldOf(f, 'spine');
  return hips && spine ? aboutX(localOf(hips, spine)) : null;
};
export const visibleOf = (f: Frame): JsonValue | undefined => f.values[VISIBLE];
export const stateName = (v: number): string => `state ${v} (${STATE_NAMES[v]})`;

export type Change = readonly [number, number];
export function referenceWeights(k: number, initial: number, changes: readonly Change[]): Weights {
  const before = changes.filter(([s]) => s <= k);
  if (!before.length) return { [initial]: 1 };
  const [s, v] = before[before.length - 1]!;
  const frozen = referenceWeights(s, initial, before.slice(0, -1));
  const f = Math.min(1, (k - s) / FADE_STEPS);
  const out: Weights = Object.fromEntries(STATE_VALUES.map((x) => [x, (frozen[x] ?? 0) * (1 - f)]));
  out[v] = (out[v] ?? 0) + f;
  return out;
}
export const FIRST_CHANGES: Change[] = [[300, 2], [306, 0]];
export const SINGLE_CHANGES: Change[] = [[300, 2]];

export const ATTACK_STEPS = ATTACK_SPAN * FPS;
export function referenceInfluence(k: number, start: number): number {
  if (k < start) return 0;
  return Math.max(0, Math.min(1, (k - start) / FADE_STEPS, (start + ATTACK_STEPS - k) / FADE_STEPS));
}

export function expansionFailures(reply: JsonObject, clips: readonly string[]): string[] {
  const rows = Array.isArray(reply['expansions']) ? reply['expansions'].filter(isObject) : [];
  const row = rows.find((r) => r['instance'] === RECIPE);
  if (!row) return [`deep_show lists no expansion of the recipe placement ${RECIPE}: ${JSON.stringify(reply['expansions'] ?? null).slice(0, 1500)}`];
  const out: string[] = [];
  const listed = new Set(['instance', 'kind', 'pack', 'key', 'seeds', 'broken_out', 'derived', 'channels', 'placements', 'drivers', 'switch']);
  const entries = (v: JsonValue | undefined): JsonValue[] => (Array.isArray(v) ? v : isObject(v) ? Object.values(v) : []);
  if (!String(row['kind'] ?? '').includes('anim.states')) out.push(`the expansion of ${RECIPE} is listed as kind ${JSON.stringify(row['kind'])}, not anim.states@1`);
  for (const [key, value] of Object.entries(row)) {
    if (!listed.has(key)) out.push(`the expansion of ${RECIPE} lists ${key} beside its placements, drivers and switch cases: ${JSON.stringify(value).slice(0, 600)}`);
    else if (['seeds', 'broken_out', 'derived', 'channels'].includes(key) && entries(value).length) out.push(`the expansion of ${RECIPE} lists ${key} beside its placements, drivers and switch cases: ${JSON.stringify(value).slice(0, 600)}`);
  }
  const placements = entries(row['placements']).filter(isObject);
  const placed = placements.map((p) => String(p['clip'])).sort();
  if (JSON.stringify(placed) !== JSON.stringify([...clips].sort())) out.push(`the expansion of ${RECIPE} lists placements of the clips ${JSON.stringify(placed)}, not one each of ${JSON.stringify(clips)}`);
  const started = placements.filter((p) => p['start_on'] !== undefined);
  const onAttack = started.filter((p) => p['clip'] === 'attack' && JSON.stringify(p['start_on']).includes(`${LOGIC}.occurrences`) && JSON.stringify(p['start_on']).includes('attack'));
  if (started.length !== 1 || onAttack.length !== 1) out.push(`the expansion of ${RECIPE} starts ${started.length} placements on start_on, not the attack clip alone on ${LOGIC}.occurrences of kind attack: ${JSON.stringify(started).slice(0, 600)}`);
  if (!entries(row['switch']).length) out.push(`the expansion of ${RECIPE} lists no switch cases: ${JSON.stringify(row['switch'] ?? null).slice(0, 600)}`);
  if (!entries(row['drivers']).length) out.push(`the expansion of ${RECIPE} lists no drivers: ${JSON.stringify(row['drivers'] ?? null).slice(0, 600)}`);
  return out;
}
