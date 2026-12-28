import { join } from 'node:path';
import { expect } from 'vitest';
import { DOC_ID, REPO, brief, coefficientsWith, deepShowRun, isObject, replies, scenario, showCall, type JsonObject, type JsonValue } from '../4631/helpers.ts';

export { failsNaming, none, useDeepShow, useScratch } from '../4631/helpers.ts';
export type { JsonObject } from '../4631/helpers.ts';

export const TAG = '#5876.272b8824';
export const SIZE: [number, number] = [1920, 1080];
export const FIGURE_GPU_MS = 2;
export const SHIPPED_COSTS = join(REPO, 'crates', 'deep-canvas', 'costs.json');

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

const camera: JsonObject = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'perspective', position: [0, 0, 6], target: [0, 0, 0], fov: 40, near: 0.1, far: 200 } };
const floor: JsonObject = { id: 'floor', kind: 'mark.box@1', name: 'Floor', order: 'a1', params: { size: [8, 0.1, 8] }, at: { pos: [0, -1, 0] } };
const eightScreenPuffs: JsonObject = {
  id: 'haze', kind: 'particles@1', name: 'Haze', order: 'a2', at: { pos: [0, 0, 0] },
  params: {
    count: 8, emit: { shape: 'point', bursts: [{ t: 0, count: 8 }] }, life: [60, 60],
    motion: { ballistic: { velocity: [0, 0, 0], gravity: [0, 0, 0], drag: 0 } },
    draw: 'puff', size: 4000, opacity: 1, color: [{ at: 0, role: 'accent' }], seed: 7,
  },
};

export function figureScene(withPlant: boolean): JsonObject {
  return {
    format: 1, profile: 'scene', title: withPlant ? 'Haze over the floor' : 'The floor', description: 'A floor under a camera, with or without eight full-screen puffs.',
    size: SIZE, camera: 'cam', seed: 7, transport: { span: '60s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'figure' },
    items: withPlant ? { cam: camera, floor, haze: eightScreenPuffs } : { cam: camera, floor },
  };
}

export function costsPricingPuffsAtAlmostNothing(dir: string): string {
  return coefficientsWith(dir, 'cheap-puffs.json', {
    'effects.particles': { ns_per_pass: 1, bytes_per_px: 8, rw_bytes_per_px: 12, us_per_mb: 0.0001, step_mb: 0, us_per_mb_above: 0.0001, source: 'measured' },
  });
}

const frameCostCall = (): JsonObject => ({ call: 'deep_query', session: 'sess-alpha', doc: DOC_ID, what: 'frame_cost', of: '0s', window: 120, cap: 200 });

export function readFrameCost(bin: string, costs: string, evidence: string, document: JsonObject, what: string): JsonObject {
  if (process.platform !== 'darwin') inconclusive(`${what} is read on the reference Mac under the GPU lease; this is ${process.platform}`);
  const [shown, read] = replies(deepShowRun(bin, costs, scenario(evidence, [showCall(document), frameCostCall()])), 2);
  if (read!['status'] === 'INCONCLUSIVE') inconclusive(`${what} reads INCONCLUSIVE: ${brief(read, 1500)}`);
  expect(Array.isArray(read!['rows']), `${what} answers rows; deep_show gave ${brief(shown, 800)}; the read gave ${brief(read, 2000)}`).toBe(true);
  return read!;
}

export const rowsOf = (read: JsonObject): JsonObject[] => (read['rows'] as JsonValue[]).filter(isObject);
export const passIdsOf = (read: JsonObject): string[] => rowsOf(read).filter((r) => r['kind'] === 'pass').map((r) => String(r['id']));

export function framePercentile(read: JsonObject, column: 'gpu_ms' | 'cpu_ms', p: 'p50' | 'p95'): number {
  const frame = read['frame'];
  const cell = isObject(frame) ? frame[column] : undefined;
  const v = isObject(cell) ? cell[p] : undefined;
  expect(typeof v === 'number' && Number.isFinite(v), `the read's frame.${column}.${p} is a number: ${brief(frame)}`).toBe(true);
  return v as number;
}

export function onlyPassAddedByThePlant(planted: JsonObject, unplanted: JsonObject): string {
  const without = new Set(passIdsOf(unplanted));
  const added = passIdsOf(planted).filter((id) => !without.has(id));
  expect(added, `exactly one pass row is in the read with the planted puffs and gone without them; with: ${passIdsOf(planted).join(', ')}; without: ${[...without].join(', ')}`).toHaveLength(1);
  return added[0]!;
}

export function rankingFailures(read: JsonObject, plantedPass: string): string[] {
  const out: string[] = [];
  const first = rowsOf(read)[0];
  if (!first || first['kind'] !== 'pass' || first['id'] !== plantedPass) out.push(`the first row is ${brief(first, 300)}, not the planted pass ${plantedPass}`);
  const passes = rowsOf(read).filter((r) => r['kind'] === 'pass');
  for (let i = 1; i < passes.length; i++) {
    const [above, below] = [passes[i - 1]!, passes[i]!];
    if (Number(below['gpu_ms']) > Number(above['gpu_ms'])) out.push(`pass row ${String(below['id'])}, measured ${String(below['gpu_ms'])} ms, ranks below ${String(above['id'])}, measured ${String(above['gpu_ms'])} ms`);
  }
  return out;
}

export function rankedByEstimateAlone(read: JsonObject): JsonObject {
  return { ...read, rows: [...rowsOf(read)].sort((a, b) => Number(b['saves_ms']) - Number(a['saves_ms'])) };
}

export function savesMsOf(read: JsonObject, id: string): number {
  const row = rowsOf(read).find((r) => r['kind'] === 'pass' && r['id'] === id);
  expect(typeof row?.['saves_ms'], `the pass row ${id} carries saves_ms: ${brief(row)}`).toBe('number');
  return row!['saves_ms'] as number;
}
