import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, codes10, fbmAtTheBase, frameOf, readStorageF32, requireMetal, runCalls, seeded, show, useOut, useReleaseDeepGpu, writeF32,
  type Fbm, type JsonObject,
} from './helpers.ts';

const N = 1000;
const PLAIN = { lacunarity: 2, gain: 0.5, period: [0, 0] as [number, number] };

const DRAWN: Record<string, Fbm> = {
  o1: { octaves: 1, seed: 7, ...PLAIN },
  o2: { octaves: 2, seed: 7, ...PLAIN },
  o3: { octaves: 3, seed: 11, ...PLAIN },
  o4: { octaves: 4, seed: 7, ...PLAIN },
  o5: { octaves: 5, seed: 7, ...PLAIN },
  o6: { octaves: 6, seed: 3, ...PLAIN },
  o7: { octaves: 7, seed: 7, ...PLAIN },
  o8: { octaves: 8, seed: 7, ...PLAIN },
  tiled: { octaves: 6, seed: 7, lacunarity: 2, gain: 0.5, period: [8, 8] },
  shaped: { octaves: 5, seed: 13, lacunarity: 2.5, gain: 0.55, period: [0, 0] },
};

function points(): number[] {
  const r = seeded(5778);
  return Array.from({ length: 2 * N }, () => Math.round((r() * 40 - 20) * 65536) / 65536);
}

const u32 = (value: number): JsonObject => ({ op: 'const@1', args: { value, type: 'u32' } });
function fbmOperator(id: string, f: Fbm): JsonObject {
  const args: JsonObject = { p: 'p', seed: 'seed', octaves: f.octaves, lacunarity: f.lacunarity, gain: f.gain };
  if (f.period[0] > 0) args['period'] = f.period;
  return {
    id, kind: 'compute', origin: 'composed', about: `The #5778 golden ${id}: fbm@1 over seeded points.`,
    inputs: { pts: { type: 'f32', count: 2 * N, from: { storage: { op: 'core', output: 'pts' } } } },
    steps: {
      e: { op: 'element@1', args: {} }, two: u32(2), one: u32(1),
      i0: { op: 'mul@1', args: { a: 'e', b: 'two' } }, i1: { op: 'add@1', args: { a: 'i0', b: 'one' } },
      px: { op: 'read@1', args: { buf: 'pts', i: 'i0' } }, py: { op: 'read@1', args: { buf: 'pts', i: 'i1' } },
      p: { op: 'compose@1', args: { x: 'px', y: 'py' } }, seed: u32(f.seed),
      n: { op: 'fbm@1', args },
      w: { op: 'write@1', args: { buf: 'out', i: 'e', v: 'n' } },
    },
    outputs: { out: { storage: { type: 'f32', count: N } } }, elements: N, workgroup: 64, cost: { ns_per_element: 5 },
  };
}

function goldenMismatches(bin: string, out: string, planted?: string): string[] {
  requireMetal('drawing fbm@1');
  const pts = points();
  const names = Object.keys(DRAWN);
  const [reply] = runCalls(bin, out, [{
    call: 'check_operator', operators: names.map((n) => fbmOperator(n, DRAWN[n]!)),
    data: { pts: writeF32(out, 'pts.f32', pts) }, read: names.map((n) => `${n}.out`), reference: true,
  }], planted);
  const frame = frameOf(reply!);
  expect(frame.outcome, `the fbm@1 frame checks and runs: ${show(frame.issues)}`).toBe('accepted');
  const problems: string[] = [];
  for (const name of names) {
    const f = DRAWN[name]!;
    const gpu = readStorageF32(out, frame.read[`${name}.out`], `${name}.out`);
    const reference = readStorageF32(out, frame.reference[`${name}.out`], `${name}.out's f64 reference`);
    let lo = Infinity;
    let hi = -Infinity;
    let offGolden = 0;
    let offReference = 0;
    let first = '';
    for (let k = 0; k < N; k++) {
      const p: [number, number] = [pts[2 * k]!, pts[2 * k + 1]!];
      const golden = fbmAtTheBase(p, f);
      lo = Math.min(lo, gpu[k]!);
      hi = Math.max(hi, gpu[k]!);
      if (codes10(gpu[k]!, golden) > 1 && offGolden++ === 0) first = `p = (${p[0]}, ${p[1]}): drawn ${gpu[k]}, golden ${golden}`;
      if (codes10(reference[k]!, golden) > 1) offReference++;
    }
    if (offGolden) problems.push(`${name} (${show(f)}): ${offGolden} of ${N} values past one 10-bit code of the base's fbm@1 (first at ${first})`);
    if (offReference) problems.push(`${name}: the frame's f64 reference leaves the base's fbm@1 at ${offReference} of ${N} points`);
    if (hi - lo < 0.1) problems.push(`${name} spreads only from ${lo} to ${hi}: equal values prove nothing`);
  }
  return problems;
}

describe('#5778 every fbm@1 the canvas draws keeps its golden', () => {
  const bin = useReleaseDeepGpu();
  const out = useOut();

  it(`${AC[2]} fbm@1 drawn on the GPU at one to eight octaves, with a period and with its own lacunarity and gain, matches the base's fbm@1 within one 10-bit code at 1,000 points, as does the frame's f64 reference`, () => {
    expect(goldenMismatches(bin(), out()).slice(0, 20)).toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} twin: a planted fbm@1 that wraps only its first octave on the period (--planted period_first_octave) leaves the golden, naming the periodic fbm`, () => {
    const problems = goldenMismatches(bin(), out(), 'period_first_octave');
    expect(problems.filter((p) => p.startsWith('tiled ')), `the check names the periodic fbm: ${problems.slice(0, 3).join('; ') || 'none'}`).not.toEqual([]);
  }, TIMEOUT);
});
