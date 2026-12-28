import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, fmt, runGpu, sha256, shown, tilde, useDir, useGpu, type JsonObject, type Planted } from '../178/helpers.ts';
import {
  BINS, NODES_PER_RECT, binOf, gridRect, halvesAlongLongerArc, integrateRect, pooledPearson, writeRectNodes, type Rect,
} from './lobe-quadrature.ts';

const gpu = useGpu();
const dir = useDir();

const LOBES = ['diffuse', 'specular', 'coat', 'sheen', 'transmission', 'fiber'] as const;
type Lobe = (typeof LOBES)[number];
const ROUGHNESSES = [0.05, 0.3, 1];
const VIEW_DEGREES = [0, 45, 80];
const DRAWS = 1_000_000;
const CASES = LOBES.length * ROUGHNESSES.length * VIEW_DEGREES.length;
const P_FLOOR = 0.01 / CASES;
const STANDARD_ERRORS = 4;
const F32_ROUNDING_ALLOWANCE = 1e-5;
const MAX_ROUNDS = 30;
const MAX_ACTIVE_RECTS = 100_000;

interface Case { lobe: Lobe; roughness: number; view: number; name: string }
interface Drawn { cos: Float64Array; phi: Float64Array; fcos: Float64Array; byBin: Int32Array[]; none: number; mean: number; se: number; nonFinite: number }
interface Integrated { mass: Float64Array; albedo: number }

const casesOf = (lobe: Lobe): Case[] =>
  ROUGHNESSES.flatMap((roughness) => VIEW_DEGREES.map((view) => ({ lobe, roughness, view, name: `the ${lobe} lobe at view ${view}° and roughness ${roughness}` })));
const lobeCall = (c: Case, extra: JsonObject): JsonObject => ({ call: 'final_lobe', lobe: c.lobe, roughness: c.roughness, view: c.view, ...extra });

function readFloats(out: string, sha: unknown, count: number, what: string): Float32Array {
  expect(sha, `${what} is written, named by its SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const path = join(out, `${String(sha)}.f32`); const bytes = readFileSync(path);
  expect(sha256(bytes), `${what}: the file hashes to its name`).toBe(sha);
  expect(bytes.length, `${what}: ${count} f32 values`).toBe(count * 4);
  rmSync(path);
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
}

function drawDirections(bin: string, out: string, cases: Case[], planted?: Planted): Drawn[] {
  const replies = runGpu(bin, out, cases.map((c) => lobeCall(c, { mode: 'draw', count: DRAWS })), planted ? { planted } : {});
  return replies.map((reply, k) => {
    expect(reply['code'], `${cases[k]!.name}: the sampler answered: ${tilde(shown(reply))}`).toBeUndefined();
    const v = readFloats(out, reply['samples'], DRAWS * 5, `${cases[k]!.name}: the drawn directions`);
    const cos = new Float64Array(DRAWS); const phi = new Float64Array(DRAWS); const fcos = new Float64Array(DRAWS);
    const bins = new Int32Array(DRAWS).fill(-1); const counts = new Int32Array(BINS);
    let none = 0; let sum = 0; let squares = 0; let nonFinite = 0;
    for (let s = 0; s < DRAWS; s++) {
      const [x, y, z, p, w] = [v[s * 5]!, v[s * 5 + 1]!, v[s * 5 + 2]!, v[s * 5 + 3]!, v[s * 5 + 4]!];
      const length = Math.hypot(x, y, z);
      if (!(p > 0) || !(length > 0)) { none += 1; continue; }
      if (!Number.isFinite(w) || !Number.isFinite(p)) { nonFinite += 1; continue; }
      sum += w; squares += w * w;
      cos[s] = Math.max(-1, Math.min(1, z / length)); phi[s] = (Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI);
      fcos[s] = w * p;
      bins[s] = binOf(cos[s]!, phi[s]!); counts[bins[s]!]! += 1;
    }
    const byBin = Array.from({ length: BINS }, (_, b) => new Int32Array(counts[b]!));
    const fill = new Int32Array(BINS);
    for (let s = 0; s < DRAWS; s++) if (bins[s]! >= 0) byBin[bins[s]!]![fill[bins[s]!]!++] = s;
    const mean = sum / DRAWS;
    return { cos, phi, fcos, byBin, none, mean, se: Math.sqrt(Math.max(0, squares / DRAWS - mean * mean) / (DRAWS - 1)), nonFinite };
  });
}

function evaluateRects(bin: string, out: string, cases: Case[], rects: Rect[][], round: number, planted?: Planted): void {
  const asked = cases.map((_, k) => k).filter((k) => rects[k]!.length > 0);
  if (asked.length === 0) return;
  const calls = asked.map((k) => {
    const nodes = new Float32Array(rects[k]!.length * NODES_PER_RECT * 3);
    rects[k]!.forEach((r, i) => writeRectNodes(r, nodes, i * NODES_PER_RECT));
    const path = join(out, `nodes-${k}-${round}.f32`);
    writeFileSync(path, nodes);
    return lobeCall(cases[k]!, { mode: 'eval', directions: path });
  });
  const replies = runGpu(bin, out, calls, planted ? { planted } : {});
  replies.forEach((reply, i) => {
    const k = asked[i]!;
    expect(reply['code'], `${cases[k]!.name}: the pdf answered: ${tilde(shown(reply))}`).toBeUndefined();
    const values = readFloats(out, reply['values'], rects[k]!.length * NODES_PER_RECT * 2, `${cases[k]!.name}: pdf and f·cos at the quadrature nodes`);
    rects[k]!.forEach((r, j) => integrateRect(r, values, j * NODES_PER_RECT));
    rmSync(join(out, `nodes-${k}-${round}.f32`));
  });
}

function hidesAPeakOfFCos(r: Rect, kids: Rect[], d: Drawn): boolean {
  const nodeF = Math.max(r.peakF, ...kids.map((x) => x.peakF)); const solidAngle = (r.c1 - r.c0) * (r.p1 - r.p0);
  for (const s of r.draws) if (Math.abs(d.fcos[s]!) > 2 * nodeF && Math.abs(d.fcos[s]!) * solidAngle >= 1e-7) return true;
  return false;
}

function integratePdfs(bin: string, out: string, cases: Case[], drawn: Drawn[], planted?: Planted): Integrated[] {
  const totals = cases.map((): Integrated => ({ mass: new Float64Array(BINS), albedo: 0 }));
  let active: Rect[][] = cases.map((_, k) => Array.from({ length: BINS }, (_, b) => gridRect(b, drawn[k]!.byBin[b]!)));
  evaluateRects(bin, out, cases, active, 0, planted);
  for (let round = 1; active.some((a) => a.length > 0); round++) {
    const kids = active.map((rects, k) => rects.flatMap((r) => halvesAlongLongerArc(r, drawn[k]!.cos, drawn[k]!.phi)));
    evaluateRects(bin, out, cases, kids, round, planted);
    active = active.map((rects, k) => {
      const last = round >= MAX_ROUNDS || rects.length > MAX_ACTIVE_RECTS;
      return rects.flatMap((r, i) => {
        const halves = kids[k]!.slice(2 * i, 2 * i + 2);
        const p = halves.reduce((s, x) => s + x.p, 0); const f = halves.reduce((s, x) => s + x.f, 0);
        const steadyP = Math.abs(p - r.p) * DRAWS <= 0.02 * Math.sqrt(Math.max(1, p * DRAWS));
        const steadyF = Math.abs(f - r.f) <= 1e-9 + 1e-6 * Math.abs(f);
        if (last || !Number.isFinite(p + f) || (steadyP && steadyF && !hidesAPeakOfFCos(r, halves, drawn[k]!))) {
          totals[k]!.mass[r.bin] = totals[k]!.mass[r.bin]! + p; totals[k]!.albedo += f;
          return [];
        }
        return halves;
      });
    });
  }
  return totals;
}

function judgeCase(c: Case, d: Drawn, q: Integrated): string[] {
  const failures: string[] = [];
  if (d.nonFinite > 0) failures.push(`${c.name}: ${d.nonFinite} draws carry a pdf or weight that is not finite`);
  const observed = [...d.byBin.map((b) => b.length), d.none];
  const mass = q.mass.reduce((s, x) => s + x, 0);
  const expected = [...Array.from(q.mass, (x) => DRAWS * Math.max(0, x)), DRAWS * Math.max(0, 1 - mass)];
  const test = pooledPearson(observed, expected);
  if (!(test.p >= P_FLOOR)) failures.push(`${c.name}: χ² ${fmt(test.chi2)} on ${test.dof} degrees of freedom gives p = ${test.p.toExponential(3)}, under ${fmt(P_FLOOR)}; the pdf integrates to ${fmt(mass)} over the grid`);
  const gap = Math.abs(d.mean - q.albedo);
  if (!(gap <= STANDARD_ERRORS * d.se + F32_ROUNDING_ALLOWANCE)) {
    failures.push(`${c.name}: the mean of f·cos ÷ pdf is ${fmt(d.mean)} and the albedo by quadrature ${fmt(q.albedo)}, ${fmt(gap / Math.max(d.se, 1e-300))} standard errors apart`);
  }
  return failures;
}

function lobeFailures(lobes: readonly Lobe[], planted?: Planted): string[] {
  return lobes.flatMap((lobe) => {
    const out = dir(); const cases = casesOf(lobe);
    const drawn = drawDirections(gpu(), out, cases, planted);
    const integrated = integratePdfs(gpu(), out, cases, drawn, planted);
    return cases.flatMap((c, k) => judgeCase(c, drawn[k]!, integrated[k]!));
  });
}

describe(`${AC[19]} each lobe's GPU sampler draws the pdf it reports and weighs to its albedo`, () => {
  it(`${AC[19]} every lobe at roughness 0.05, 0.3 and 1 and view 0°, 45° and 80° passes Pearson χ² on 32 × 64 (cos θ, φ) cells at p ≥ 0.01 ÷ 54, and its mean f·cos ÷ pdf is its f64 albedo within 4 standard errors`, () => {
    const failures = lobeFailures(LOBES);
    expect(failures, `the final's lobe samplers:\n  ${failures.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[19]} planted specular_pdf_without_jacobian fails, naming the lobe, the view angle and the roughness`, () => {
    const failures = lobeFailures(['specular'], 'specular_pdf_without_jacobian');
    expect(failures.length, 'a specular pdf without the 1 ÷ (4 |v·h|) Jacobian fails the lobe check').toBeGreaterThan(0);
    for (const f of failures) expect(f, 'each failure names the lobe, the view angle and the roughness').toMatch(/the specular lobe at view \d+° and roughness [\d.]+/);
  }, TIMEOUT);

  it(`${AC[19]} planted fiber_draws_uniform_sphere keeps its mean and fails χ², naming the lobe, the view angle and the roughness`, () => {
    const failures = lobeFailures(['fiber'], 'fiber_draws_uniform_sphere');
    const chi = failures.filter((f) => f.includes('χ²'));
    expect(chi.length, `a fiber sampler drawing uniformly on the sphere fails χ²; the failures were:\n  ${failures.join('\n  ')}`).toBeGreaterThan(0);
    for (const f of chi) expect(f, 'each χ² failure names the lobe, the view angle and the roughness').toMatch(/the fiber lobe at view \d+° and roughness [\d.]+/);
    expect(failures.filter((f) => f.includes('standard errors apart')), 'the uniform fiber sampler, weighted by its own pdf, keeps its mean').toEqual([]);
  }, TIMEOUT);
});
