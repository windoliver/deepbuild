import { describe, expect, it } from 'vitest';
import { ID, WRITER, isObject, look, none, requireMacos, runGpu, scratch, short, useBins, writeJson, type JsonObject } from './show-helpers.ts';

const bins = useBins();
const BATCHES = 100;
const EFFECTS = 50;
const OPERATORS = 50;
const SIZE: [number, number] = [64, 64];
const LONG = 2_000;
const LABEL_BYTES_AT_BASE = (BATCHES - 1) * (EFFECTS * LONG + OPERATORS * 2 * LONG);
const LIMIT = LABEL_BYTES_AT_BASE / 2;
const LOOK = look('labels-3526', { basis: 'physical' });
const FRAME_COLOR: JsonObject = { type: 'texture', from: { texture: { target: { op: 'core', output: 'color' } } } };

const idOf = (prefix: string, batch: number, k: number): string => `${prefix}${batch}_${k}_`.padEnd(LONG, 'x');

function gradePass(order: number): JsonObject {
  return {
    kind: 'gpu.pass@1',
    params: {
      origin: 'composed', about: 'A grade for the timing labels of issue 3526.',
      inputs: { src: FRAME_COLOR },
      steps: {
        px: { op: 'pixel@1', args: {} },
        c: { op: 'load@1', args: { tex: 'src', ixy: 'px' } },
        rgb_r: { op: 'split@1', args: { x: 'c', pick: 'x' } },
        rgb_g: { op: 'split@1', args: { x: 'c', pick: 'y' } },
        rgb_b: { op: 'split@1', args: { x: 'c', pick: 'z' } },
        rgb: { op: 'compose@1', args: { x: 'rgb_r', y: 'rgb_g', z: 'rgb_b' } },
        ca: { op: 'split@1', args: { x: 'c', pick: 'w' } },
        s2: { op: 'mul@1', args: { a: 'rgb', b: 0.99 } },
        res: { op: 'add@1', args: { a: 's2', b: 0.001 } },
        oa: { op: 'add@1', args: { a: 'ca', b: 0.0 } },
        o_r: { op: 'split@1', args: { x: 'res', pick: 'x' } },
        o_g: { op: 'split@1', args: { x: 'res', pick: 'y' } },
        o_b: { op: 'split@1', args: { x: 'res', pick: 'z' } },
        out: { op: 'compose@1', args: { x: 'o_r', y: 'o_g', z: 'o_b', w: 'oa' } },
      },
      outputs: { color: 'out', blend: 'replace' },
      chain: 'effects', order: `a${String(order).padStart(3, '0')}`, resolution: 'full', cost: { ns_per_px: 0.1 }, fallback: 'look', fuse: 'none',
    },
  };
}

const ripple = (): JsonObject => ({
  kind: 'effect@1',
  params: { kind: 'wave_field', anchor: 'centre', axis: [0, 1, 0], wave_field: { amplitude: 2, wavelength: 0.6, speed: 0.8, radius: 3, role: 'ink' } },
  at: { pos: [0, 0, 0] },
});

interface Batch { doc: JsonObject; effects: string[]; operators: string[] }
function batch(n: number, distinct: boolean): Batch {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 6], target: [0, 0.6, 0], fov: 40 } },
    sky: { kind: 'sky@1', params: { top: [0.2, 0.2, 0.25, 1], low: [0.1, 0.1, 0.1, 1], ambient_top: [0.3, 0.3, 0.3], ambient_low: [0.1, 0.1, 0.1] } },
    centre: { kind: 'mark.box@1', params: { size: [0.2, 0.2, 0.2], paint: { fill: { role: 'ink' } } }, at: { pos: [0, 0.1, 0] } },
  };
  const effects = Array.from({ length: EFFECTS }, (_, k) => idOf('e', distinct ? n : 0, k));
  const operators = Array.from({ length: OPERATORS }, (_, k) => idOf('o', distinct ? n : 0, k));
  effects.forEach((id) => { items[id] = ripple(); });
  operators.forEach((id, k) => { items[id] = gradePass(k); });
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { withIds[id] = { id, name: `Item ${k}`, order: `a${String(k).padStart(4, '0')}`, layer: 'main', ...item }; });
  return {
    doc: {
      format: 1, id: `labels-3526-${n}`, profile: 'scene', title: `Labels ${n}`, description: 'A batch of effect and operator items for the timing labels of issue 3526.',
      size: SIZE, camera: 'cam', seed: 3526, transport: { span: '2s', frame_rate: [30, 1] }, requires: { modules: { scene3d: '^1', effects: '^1' } },
      budget: { class: 'showpiece' }, layers: { main: { writer: WRITER, title: 'main', order: 'a0' } }, items: withIds,
    },
    effects,
    operators,
  };
}

interface Run { peak: number; missing: string[] }
function drawBatches(distinct: boolean): Run {
  const out = scratch();
  const batches = Array.from({ length: BATCHES }, (_, n) => batch(n, distinct));
  const calls = batches.map((b, n) => ({ call: 'view3d', look: LOOK, doc: writeJson(out, `batch-${n}`, b.doc), size: SIZE, frames: 1, fps: 30, timings: true, capture: [] }));
  const { replies, peakFootprint } = runGpu(bins('deep-gpu'), out, calls, `${BATCHES} batches of ${EFFECTS + OPERATORS} items with ${distinct ? "new" : "the same"} ${LONG}-byte IDs in each, in one deep-gpu process`);
  const missing: string[] = [];
  replies.forEach((reply, n) => {
    const frames = Array.isArray(reply['frames']) ? reply['frames'].filter(isObject) : [];
    const passes = isObject(frames[0]?.['passes_ms']) ? frames[0]!['passes_ms'] as JsonObject : null;
    if (reply['code'] !== undefined || passes === null) {
      missing.push(`batch ${n}: its frame carries no pass timings: ${short(reply)}`);
      return;
    }
    const b = batches[n]!;
    const absent = [...b.effects.map((id) => `effect/${id}`), ...b.operators.map((id) => `op.${id}`)].filter((key) => typeof passes[key] !== 'number');
    if (absent.length) missing.push(`batch ${n}: its frame's pass timings name ${EFFECTS + OPERATORS - absent.length} of its ${EFFECTS + OPERATORS} items; missing ${short(absent.map((k) => k.slice(0, 24)), 300)}`);
  });
  return { peak: peakFootprint, missing };
}

describe(`${ID.ac4} timing labels stay within their bound as item IDs churn`, () => {
  it(`${ID.ac4} one process drawing documents that name 10,000 different effect and operator item IDs, 100 at a time, holds label bytes that don't grow with the IDs drawn, and each frame's pass timings still name every item of that frame`, () => {
    requireMacos('the GPU layer');
    const churned = drawBatches(true);
    none(churned.missing.slice(0, 10), 'each frame\'s pass timings name every effect and operator item of that frame, with new IDs in each batch');
    const same = drawBatches(false);
    none(same.missing.slice(0, 10), 'each frame\'s pass timings name every effect and operator item of that frame, with the same IDs in each batch');
    const grown = churned.peak - same.peak;
    console.log(`PROOF ${ID.ac4} peak memory footprint with 10,000 different ${LONG}-byte IDs ${churned.peak} B, with the same 100 in each batch ${same.peak} B: ${grown} B apart; a label kept for each of the 9,900 more IDs takes ${LABEL_BYTES_AT_BASE} B`);
    expect(grown, `drawing 10,000 different ${LONG}-byte item IDs holds ${grown} B more than drawing the same 100 in each of the ${BATCHES} batches (peak memory footprint ${churned.peak} B against ${same.peak} B), past ${LIMIT} B, half what a label kept for each ID takes`).toBeLessThanOrEqual(LIMIT);
  }, 7_200_000);
});
