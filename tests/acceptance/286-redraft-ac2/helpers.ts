import { expect } from 'vitest';
import { arr, inconclusive, isObject, num, obj, shown, str, tilde, type JsonObject } from '../526/gpu/helpers.ts';
import { operator, step } from '../487/helpers.ts';
import { passCountDoc, passLook, skinningRows, view3d } from '../526-redraft-b/helpers.ts';
import { CHARACTER, COUNT_FRAME, FPS, VERTICES } from '../526-redraft-b/reference.ts';

export { failsNaming, none, requireMetal, runGpu, useBin, useDir, writeAsset, writeJson } from '../526-redraft-b/helpers.ts';
export { characterGlb } from '../526-redraft-b/reference.ts';
export { CHARACTER, VERTICES };
export type { JsonObject };

export const AC2 = 'AC2 #286.3afa0968';
export const TIMEOUT = 7_200_000;
export const OPERATOR = 'bind_push';
export const PRESKIN = 'preskin';
export const PASSES = ['color', 'prepass', 'cascade.0', 'cascade.1', 'cascade.2', 'local.spot_a.0', 'local.spot_b.0', 'local.spot_c.0'];
const PUSH_M = 0.005;

const SPOT_C: JsonObject = { kind: 'light.spot@1', params: { power: 300, color: [1, 1, 1], shadow: true, inner: 30, outer: 40 }, at: { pos: [-0.5, 3, 0.4], rot: [-90, 0, 0] } };
const SKIN: JsonObject = { kind: 'material@1', params: { base_color: [0.8, 0.62, 0.52, 1], roughness: 0.6, op: OPERATOR } };
const BIND_PUSH: JsonObject = operator(`Pushes each vertex ${PUSH_M * 1000} mm along its bind normal, before skinning.`, { push: step('mul@1', { a: 'bn', b: PUSH_M }) }, { vertex_offset: 'push' }, {
  vertex_space: 'bind', offset_max: PUSH_M, inputs: { bn: { from: { bind: 'normal' }, type: 'vec3' } },
});

function withItems(doc: JsonObject, extra: Record<string, JsonObject>): JsonObject {
  const items = { ...obj(doc['items'], 'the scene\'s items') };
  const layer = str(obj(items[CHARACTER], `the scene's ${CHARACTER}`)['layer'], `${CHARACTER}'s layer`);
  const first = Object.keys(items).length;
  Object.entries(extra).forEach(([id, item], k) => { items[id] = { id, name: id, order: `a${String(first + k).padStart(4, '0')}`, layer, ...item }; });
  return { ...doc, items };
}

export function eightPassScene(sha: string, withOperator: boolean): JsonObject {
  const scene = withItems(passCountDoc(sha), { spot_c: SPOT_C, ...(withOperator ? { [OPERATOR]: BIND_PUSH, skin: SKIN } : {}) });
  const items = obj(scene['items'], 'the scene\'s items');
  if (withOperator) items[CHARACTER] = { ...obj(items[CHARACTER], `the scene's ${CHARACTER}`), material: 'skin' };
  return { id: `eight-passes-286-ac2${withOperator ? '-bind' : ''}`, ...scene, light_policy: { shadowed: { spots: 3 } } };
}

export const oneFrame = (doc: string, asset: { sha: string; path: string }): JsonObject =>
  view3d({ doc, asset, look: passLook(false), from: COUNT_FRAME, frames: 1, fps: FPS, extra: { counts: true, capture: [COUNT_FRAME], targets: ['final', 'ids'] } });

function countFrame(reply: JsonObject, what: string): JsonObject | string {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  if (reply['code'] !== undefined) return `${what}: the view3d call was refused: ${tilde(shown(reply))}`;
  const frame = arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`)).find((f) => f['frame'] === COUNT_FRAME);
  expect(frame, `${what}: frame ${COUNT_FRAME} is in the reply`).toBeDefined();
  return frame!;
}

export interface DrawnPasses { passes: string[]; vertices: number }
export function drawnPasses(reply: JsonObject, what: string): DrawnPasses {
  const frame = countFrame(reply, what);
  if (typeof frame === 'string') expect.fail(frame);
  const mine = skinningRows(frame, what).filter((r) => r.item === CHARACTER);
  return { passes: [...new Set(mine.map((r) => r.pass))].sort(), vertices: mine.reduce((s, r) => s + r.vertices, 0) };
}

export interface StepRow { pass: string; item: string; op: string; vertices: number }
export type VertexSteps = { rows: StepRow[] } | { refused: string };
export function vertexSteps(reply: JsonObject, what: string): VertexSteps {
  const frame = countFrame(reply, what);
  if (typeof frame === 'string') return { refused: frame };
  const counts = frame['counts'];
  const rows = isObject(counts) ? counts['vertex_steps'] : undefined;
  if (!Array.isArray(rows)) return { refused: `${what}: frame ${COUNT_FRAME} carries no counts.vertex_steps; its counts read ${shown(counts)}` };
  return {
    rows: rows.map((r, i) => {
      const o = obj(r, `${what}: vertex_steps[${i}]`);
      return { pass: str(o['pass'], `${what}: vertex_steps[${i}].pass`), item: str(o['item'], `${what}: vertex_steps[${i}].item`), op: String(o['op']), vertices: num(o['vertices'], `${what}: vertex_steps[${i}].vertices`) };
    }),
  };
}

const listed = (rows: readonly StepRow[]): string => rows.map((r) => `${r.pass} (${r.vertices})`).join(', ') || 'none';

export function oncePerTimeFailures(steps: VertexSteps, drawn: readonly string[], what: string): string[] {
  const frame = `frame ${COUNT_FRAME}, which draws ${CHARACTER} in ${drawn.length} passes (${drawn.join(', ')})`;
  if ('refused' in steps) return [`${steps.refused}; ${frame}`];
  const mine = steps.rows.filter((r) => r.item === CHARACTER);
  const total = mine.reduce((s, r) => s + r.vertices, 0);
  const out: string[] = [];
  if (total !== VERTICES) out.push(`${what}: ${frame}: ${OPERATOR}'s vertex steps ran on ${total} vertices of ${CHARACTER}, ${VERTICES} wanted for one evaluated time; the rows: ${listed(mine)}`);
  const elsewhere = mine.filter((r) => r.pass !== PRESKIN);
  if (elsewhere.length > 0) out.push(`${what}: ${frame}: vertex steps ran outside the ${PRESKIN} dispatches, in ${listed(elsewhere)}`);
  return out;
}
