import { describe, expect, it } from 'vitest';
import { MIB, liveReply, requireMetal, useBuilds, useOut, type JsonObject } from '../379/helpers.ts';
import { asItem, checkCall, checked, compute, figure, liveCall, pass, payload, run, writeJson } from '../429/helpers.ts';

const builds = useBuilds(['default']);
const out = useOut();

const ID = '#6323.80e0264c';
const WRITER = 'agent:alpha';
const SIZE: [number, number] = [1280, 720];
const FRAMES = 12;
const METAL_PAGE_BYTES = 16_384;
const PIPELINE_PACKING_BETWEEN_TWO_STARTS = (46 + 164) * METAL_PAGE_BYTES;
const TOLERANCE = MIB + PIPELINE_PACKING_BETWEEN_TWO_STARTS;

interface Reading { frame: number; count: number; growth: number }
interface ComputeSizes { rows: number; sheet: [number, number]; block: [number, number, number] }

const bytes = (n: number): string => `${n.toLocaleString('en-US')} B`;
const step = (op: string, args: JsonObject = {}): JsonObject => ({ op, args });

function iteratedPass(id: string, pingPong: 'quarter' | 'full'): JsonObject {
  const body: JsonObject = {
    steps: { b_px: step('pixel@1'), b_last: step('load@1', { tex: 'prev', ixy: 'b_px' }), b_out: step('mul@1', { a: 'b_last', b: 0.5 }) },
    outputs: { color: 'b_out' },
  };
  return pass(id, {
    px: step('pixel@1'),
    runs: step('iterate@1', { count: 2, index: 'k', ping_pong: { format: 'rgba16float', resolution: pingPong }, body }),
    last: step('load@1', { tex: 'runs', ixy: 'px' }),
    color: step('load@1', { tex: 'src', ixy: 'px' }),
    bounded: step('clamp@1', { x: 'last', lo: 0, hi: 1 }),
    out: step('add@1', { a: 'color', b: 'bounded' }),
  }, { resolution: 'half' });
}

function writersOf({ rows, sheet, block }: ComputeSizes): JsonObject[] {
  const texel = step('const@1', { value: [1, 1, 1, 1], type: 'vec4' });
  return [
    compute('rows', { e: step('element@1'), w: step('write@1', { buf: 'out', i: 'e', v: 'e' }) }, { outputs: { out: { storage: { type: 'u32', count: rows } } } }),
    compute('sheet', { p: step('const@1', { value: [0, 0], type: 'vec2<u32>' }), c: texel, st: step('store@1', { tex: 'tex', ixy: 'p', v: 'c' }) },
      { outputs: { tex: { texture: { format: 'rgba16float', size: sheet } } }, elements: 1 }),
    compute('block', { p: step('const@1', { value: [0, 0, 0], type: 'vec3<u32>' }), c: texel, st: step('store@1', { tex: 'vol', ixy: 'p', v: 'c' }) },
      { outputs: { vol: { texture3d: { format: 'rgba8unorm', size: block } } }, elements: 1 }),
  ];
}

function withDeclaredCosts(dir: string, operators: JsonObject[]): JsonObject[] {
  return run(builds.bin(), dir, operators.map(checkCall)).map((reply, i) => {
    const operator = operators[i]!;
    const check = checked(reply, `the check of ${String(operator['id'])}`);
    expect(check.outcome, `${String(operator['id'])} checks: ${JSON.stringify(check.issues).slice(0, 1500)}`).toBe('accepted');
    const cost = Math.max(1.1 * check.estimate!, 0.01);
    return { ...operator, cost: operator['kind'] === 'compute' ? { ns_per_element: cost } : { ns_per_px: cost } };
  });
}

function readingsWith(name: string, operators: JsonObject[]): Reading[] {
  const dir = out();
  const items = Object.fromEntries(withDeclaredCosts(dir, operators).map((o) => [String(o['id']), asItem(o)]));
  const doc = writeJson(dir, `${name}.json`, payload(figure(`${name}-6323`, items, { moving: true, cls: 'figure', size: SIZE })));
  const call = liveCall({ frames: FRAMES, sessions: [{ session: 's', writer: WRITER, doc, size: SIZE }], report: ['memory'] });
  const live = liveReply(run(builds.bin(), dir, [call])[0]!, name);
  expect(live.frames.length, `${name}: every frame is reported`).toBe(FRAMES);
  return live.frames.map((f) => {
    const held = f.writers?.find((w) => w.writer === WRITER);
    expect(held, `${name}: frame ${f.frame} reports ${WRITER}'s count; its session: ${JSON.stringify(live.sessions).slice(0, 1500)}`).toBeDefined();
    return { frame: f.frame, count: held!.count_bytes, growth: f.device_bytes! - live.device_before! };
  });
}

function countsPastTheDevice(name: string, readings: Reading[]): string[] {
  return readings.filter((r) => r.count > r.growth).map((r) => `${name}, frame ${r.frame}: ${bytes(r.count)} counted, ${bytes(r.growth)} grown`);
}

function checkEachHoldsWhatTheDeviceDoes(small: Reading[], larger: Record<string, Reading[]>): void {
  const from = small.at(-1)!;
  const moves = Object.entries(larger).map(([what, readings]) => {
    const to = readings.at(-1)!;
    return { what, counted: to.count - from.count, grown: to.growth - from.growth };
  });
  console.log([
    ...Object.entries({ small, ...larger }).map(([what, readings]) => `${what}: ${bytes(readings.at(-1)!.count)} counted, ${bytes(readings.at(-1)!.growth)} grown`),
    ...moves.map((m) => `${m.what} against small: ${bytes(m.counted)} more counted, ${bytes(m.grown)} more grown`),
  ].join('\n'));
  for (const m of moves) expect(m.grown, `${m.what}: the device holds far more than the tolerance for them`).toBeGreaterThan(2 * TOLERANCE);
  for (const m of moves) {
    expect.soft(Math.abs(m.counted - m.grown), `${m.what}: the count grows by ${bytes(m.counted)} and the device's allocated size by ${bytes(m.grown)}, within 1 MiB and what pipelines pack differently between two starts`)
      .toBeLessThanOrEqual(TOLERANCE);
  }
  const past = Object.entries({ small, ...larger }).flatMap(([what, readings]) => countsPastTheDevice(what, readings));
  expect.soft(past, past.join('; ')).toEqual([]);
}

describe(`${ID} a 3D document's own operators count`, () => {
  it(`${ID} three more passes, and one pass's iterate over full-size targets in place of quarter-size ones, each add to the count what they add to the device's allocated size, and the count never passes the device's growth`, () => {
    requireMetal();
    checkEachHoldsWhatTheDeviceDoes(readingsWith('one-pass', [iteratedPass('pass_1', 'quarter')]), {
      'three more passes': readingsWith('four-passes', ['pass_1', 'pass_2', 'pass_3', 'pass_4'].map((id) => iteratedPass(id, 'quarter'))),
      'full-size iterate targets': readingsWith('full-size-iterate', [iteratedPass('pass_1', 'full')]),
    });
  }, 1_800_000);

  it(`${ID} a larger storage buffer, a larger 2D texture and a larger 3D texture that compute operators write each add to the count what they add to the device's allocated size, and the count never passes the device's growth`, () => {
    requireMetal();
    const small: ComputeSizes = { rows: 64, sheet: [16, 16], block: [4, 4, 4] };
    checkEachHoldsWhatTheDeviceDoes(readingsWith('small-outputs', writersOf(small)), {
      'a larger storage buffer': readingsWith('large-storage', writersOf({ ...small, rows: 4_194_304 })),
      'a larger 2D texture': readingsWith('large-texture', writersOf({ ...small, sheet: [2048, 1024] })),
      'a larger 3D texture': readingsWith('large-texture-3d', writersOf({ ...small, block: [128, 128, 256] })),
    });
  }, 1_800_000);
});
