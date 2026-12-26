import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, fmt, none, runGpu, sha256, shown, tilde, useDir, useGpu, type JsonObject, type Planted } from '../178/helpers.ts';
import { gaussNodes, upperGammaQ, type SphereRect } from './cpu.ts';

const gpu = useGpu();
const dir = useDir();

const LOBES = ['diffuse', 'specular', 'coat', 'sheen', 'transmission', 'fiber'] as const;
type Lobe = (typeof LOBES)[number];
const ROUGHNESSES = [0.05, 0.3, 1];
const VIEWS = [0, 45, 80];
const ALL_CASES = LOBES.length * ROUGHNESSES.length * VIEWS.length;
const DRAWS = 1_000_000;
const COS_BINS = 32;
const PHI_BINS = 64;
const BINS = COS_BINS * PHI_BINS;
const MAX_ROUNDS = 40;
const MAX_LEAVES_A_ROUND = 200_000;

interface Case { lobe: Lobe; roughness: number; view: number; name: string }
interface Draws { cos: Float64Array; phi: Float64Array; byBin: Int32Array[]; missing: number; mean: number; standardError: number; unfinite: number }
interface Cell extends SphereRect { bin: number; p: number; f: number; inside: Int32Array }
interface Quadrature { binP: Float64Array; albedo: number; error: number }

const casesOf = (lobe: Lobe): Case[] => ROUGHNESSES.flatMap((roughness) => VIEWS.map((view) => ({ lobe, roughness, view, name: `${lobe} at view ${view}° and roughness ${roughness}` })));
const binOf = (c: number, p: number): number =>
  Math.min(COS_BINS - 1, Math.floor(((c + 1) / 2) * COS_BINS)) * PHI_BINS + Math.min(PHI_BINS - 1, Math.floor((p / (2 * Math.PI)) * PHI_BINS));
function f32File(out: string, sha: unknown, floats: number, what: string): Float32Array {
  expect(sha, `${what} is written, named by its SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const path = join(out, `${String(sha)}.f32`); const bytes = readFileSync(path);
  expect(sha256(bytes), `${what}'s file hashes to its name`).toBe(sha);
  expect(bytes.length, `${what} holds ${floats} f32 values`).toBe(floats * 4);
  rmSync(path);
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
}
const lobeCall = (c: Case, rest: JsonObject): JsonObject => ({ call: 'final_lobe', lobe: c.lobe, roughness: c.roughness, view: c.view, ...rest });

function drawFromGpu(out: string, cases: Case[], planted?: Planted): Draws[] {
  const replies = runGpu(gpu(), out, cases.map((c) => lobeCall(c, { mode: 'draw', count: DRAWS })), planted ? { planted } : {});
  return replies.map((reply, k) => {
    expect(reply['code'], `${cases[k]!.name}: the draw answered: ${tilde(shown(reply))}`).toBeUndefined();
    const v = f32File(out, reply['samples'], DRAWS * 5, `${cases[k]!.name}: the drawn directions`);
    const cos = new Float64Array(DRAWS); const phi = new Float64Array(DRAWS); const bins = new Int32Array(DRAWS).fill(-1); const counts = new Int32Array(BINS);
    let missing = 0; let sum = 0; let sumSq = 0; let unfinite = 0;
    for (let s = 0; s < DRAWS; s++) {
      const x = v[s * 5]!; const y = v[s * 5 + 1]!; const z = v[s * 5 + 2]!; const pdf = v[s * 5 + 3]!; const len = Math.hypot(x, y, z);
      if (!(pdf > 0) || !(len > 0)) { missing += 1; continue; }
      const w = v[s * 5 + 4]!;
      if (!Number.isFinite(w)) { unfinite += 1; continue; }
      sum += w; sumSq += w * w;
      cos[s] = Math.max(-1, Math.min(1, z / len)); phi[s] = (Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI);
      bins[s] = binOf(cos[s]!, phi[s]!); counts[bins[s]!]! += 1;
    }
    const byBin = Array.from(counts, (n) => new Int32Array(n)); const filled = new Int32Array(BINS);
    for (let s = 0; s < DRAWS; s++) if (bins[s]! >= 0) byBin[bins[s]!]![filled[bins[s]!]!++] = s;
    const mean = sum / DRAWS;
    return { cos, phi, byBin, missing, mean, standardError: Math.sqrt(Math.max(0, sumSq / DRAWS - mean * mean) / (DRAWS - 1)), unfinite };
  });
}

function evaluateOnGpu(out: string, cases: Case[], rects: SphereRect[][], round: number, planted?: Planted): { p: number; f: number }[][] {
  const asked = cases.map((_, k) => k).filter((k) => rects[k]!.length > 0);
  const calls = asked.map((k) => {
    const dirs = new Float32Array(rects[k]!.length * 48);
    rects[k]!.forEach((r, i) => gaussNodes(r).dirs.forEach((d, j) => dirs.set(d, (i * 16 + j) * 3)));
    const path = join(out, `nodes-${k}-${round}.f32`);
    writeFileSync(path, dirs);
    return lobeCall(cases[k]!, { mode: 'eval', directions: path });
  });
  const answers: { p: number; f: number }[][] = cases.map(() => []);
  if (calls.length === 0) return answers;
  runGpu(gpu(), out, calls, planted ? { planted } : {}).forEach((reply, a) => {
    const k = asked[a]!;
    expect(reply['code'], `${cases[k]!.name}: the eval answered: ${tilde(shown(reply))}`).toBeUndefined();
    const v = f32File(out, reply['values'], rects[k]!.length * 32, `${cases[k]!.name}: the pdf and f·cos at the quadrature nodes`);
    answers[k] = rects[k]!.map((r, i) => {
      const { weights } = gaussNodes(r);
      return { p: weights.reduce((s, w, j) => s + w * v[(i * 16 + j) * 2]!, 0), f: weights.reduce((s, w, j) => s + w * v[(i * 16 + j) * 2 + 1]!, 0) };
    });
    rmSync(join(out, `nodes-${k}-${round}.f32`));
  });
  return answers;
}

const halves = (c: Cell): [SphereRect, SphereRect, SphereRect, SphereRect] => {
  const cm = (c.c0 + c.c1) / 2; const pm = (c.p0 + c.p1) / 2;
  return [{ c0: c.c0, c1: cm, p0: c.p0, p1: c.p1 }, { c0: cm, c1: c.c1, p0: c.p0, p1: c.p1 }, { c0: c.c0, c1: c.c1, p0: c.p0, p1: pm }, { c0: c.c0, c1: c.c1, p0: pm, p1: c.p1 }];
};
function integrateInF64(out: string, cases: Case[], draws: Draws[], planted?: Planted): Quadrature[] {
  const result = cases.map((): Quadrature => ({ binP: new Float64Array(BINS), albedo: 0, error: 0 }));
  const bins: SphereRect[][] = cases.map(() => Array.from({ length: BINS }, (_, b) => {
    const i = Math.floor(b / PHI_BINS); const j = b % PHI_BINS;
    return { c0: -1 + (2 * i) / COS_BINS, c1: -1 + (2 * (i + 1)) / COS_BINS, p0: (2 * Math.PI * j) / PHI_BINS, p1: (2 * Math.PI * (j + 1)) / PHI_BINS };
  }));
  const first = evaluateOnGpu(out, cases, bins, 0, planted);
  let active: Cell[][] = cases.map((_, k) => bins[k]!.map((r, b) => ({ ...r, bin: b, p: first[k]![b]!.p, f: first[k]![b]!.f, inside: draws[k]!.byBin[b]! })));
  for (let round = 1; active.some((a) => a.length > 0); round++) {
    const asked = active.map((cells) => cells.flatMap(halves));
    const got = evaluateOnGpu(out, cases, asked, round, planted);
    active = active.map((cells, k) => {
      const d = draws[k]!; const q = result[k]!; const next: Cell[] = [];
      const forced = round > MAX_ROUNDS || cells.length > MAX_LEAVES_A_ROUND;
      cells.forEach((cell, i) => {
        const h = got[k]!.slice(i * 4, i * 4 + 4);
        const pAlong = [h[0]!.p + h[1]!.p, h[2]!.p + h[3]!.p]; const fAlong = [h[0]!.f + h[1]!.f, h[2]!.f + h[3]!.f];
        const tolP = 1e-6 * Math.abs(cell.p) + 1e-3 / DRAWS; const tolF = 1e-6 * Math.abs(cell.f) + 1e-9;
        const miss = [0, 1].map((a) => Math.max(Math.abs(pAlong[a]! - cell.p) / tolP, Math.abs(fAlong[a]! - cell.f) / tolF));
        const unseen = cell.inside.length >= 4 && pAlong[0]! * DRAWS < cell.inside.length / 8;
        if (forced || !Number.isFinite(miss[0]! + miss[1]!) || (Math.max(miss[0]!, miss[1]!) <= 1 && !unseen)) {
          q.binP[cell.bin]! += pAlong[0]!; q.albedo += fAlong[0]!;
          q.error += Math.max(Math.abs(fAlong[0]! - cell.f), Math.abs(fAlong[1]! - cell.f));
          return;
        }
        const along = miss[0]! >= miss[1]! ? 0 : 1; const rects = halves(cell).slice(along * 2, along * 2 + 2);
        rects.forEach((r, s) => next.push({
          ...r, bin: cell.bin, p: h[along * 2 + s]!.p, f: h[along * 2 + s]!.f,
          inside: cell.inside.filter((n) => d.cos[n]! >= r.c0 && d.cos[n]! < r.c1 && d.phi[n]! >= r.p0 && d.phi[n]! < r.p1),
        }));
      });
      return next;
    });
  }
  return result;
}

function judged(c: Case, d: Draws, q: Quadrature): string[] {
  const failures: string[] = [];
  if (d.unfinite > 0) failures.push(`${c.name}: ${d.unfinite} drawn f·cos ÷ pdf weights are not finite`);
  const cells: [number, number][] = []; let pooled: [number, number] = [0, 0]; let mass = 0;
  for (let b = 0; b < BINS; b++) {
    const expected = DRAWS * Math.max(0, q.binP[b]!); mass += q.binP[b]!;
    if (expected < 5) pooled = [pooled[0] + d.byBin[b]!.length, pooled[1] + expected]; else cells.push([d.byBin[b]!.length, expected]);
  }
  const noDirection = DRAWS * Math.max(0, 1 - mass);
  if (noDirection < 5) pooled = [pooled[0] + d.missing + d.unfinite, pooled[1] + noDirection]; else cells.push([d.missing + d.unfinite, noDirection]);
  if (pooled[1] > 0) cells.push(pooled); else if (pooled[0] > 0) failures.push(`${c.name}: ${pooled[0]} draws land where the pdf integrates to 0`);
  const chi2 = cells.reduce((s, [o, e]) => s + (o - e) ** 2 / e, 0); const dof = cells.length - 1;
  const p = dof > 0 ? upperGammaQ(dof / 2, chi2 / 2) : 1;
  if (!(p >= 0.01 / ALL_CASES)) failures.push(`${c.name}: Pearson χ² ${fmt(chi2)} on ${dof} degrees of freedom, p = ${p.toExponential(3)}, under 0.01 ÷ ${ALL_CASES}`);
  const gap = Math.abs(d.mean - q.albedo); const allowed = 4 * d.standardError + q.error + 1e-4 * Math.abs(q.albedo);
  if (!(gap <= allowed)) failures.push(`${c.name}: the mean of f·cos ÷ pdf ${fmt(d.mean)} against the albedo ${fmt(q.albedo)} by f64 quadrature, ${fmt(gap / Math.max(d.standardError, 1e-300))} standard errors apart (allowed ${fmt(allowed)})`);
  return failures;
}
function lobeFailures(lobes: readonly Lobe[], planted?: Planted): string[] {
  return lobes.flatMap((lobe) => {
    const out = dir(); const cases = casesOf(lobe);
    const draws = drawFromGpu(out, cases, planted);
    const quadrature = integrateInF64(out, cases, draws, planted);
    return cases.flatMap((c, k) => judged(c, draws[k]!, quadrature[k]!));
  });
}

describe(`${AC[19]} each lobe's GPU sampler draws the pdf it reports and weighs to its albedo`, () => {
  it(`${AC[19]} diffuse, the compensated specular, coat, sheen, rough transmission and the fiber lobe at roughness 0.05, 0.3 and 1 and views 0°, 45° and 80° pass Pearson χ² at p ≥ 0.01 after Bonferroni over all 54 cases, and their mean f·cos ÷ pdf equals the albedo by f64 quadrature within 4 standard errors`, () => {
    none(lobeFailures(LOBES), "the final's lobe samplers");
  }, TIMEOUT);

  it(`${AC[19]} planted specular_pdf_without_jacobian fails, naming the lobe, angle and roughness`, () => {
    failsNaming(lobeFailures(['specular'], 'specular_pdf_without_jacobian'), ['specular at view', '° and roughness'], 'a specular pdf without the 1 ÷ (4 |v·h|) Jacobian');
  }, TIMEOUT);

  it(`${AC[19]} planted fiber_draws_uniform_sphere keeps its mean and fails χ², naming the lobe, angle and roughness`, () => {
    const failures = lobeFailures(['fiber'], 'fiber_draws_uniform_sphere');
    failsNaming(failures.filter((f) => f.includes('Pearson χ²')), ['fiber at view', '° and roughness'], 'a fiber sampler drawing uniformly on the sphere, weighted correctly');
    expect(failures.filter((f) => f.includes('standard errors apart')), 'the uniform fiber sampler, weighted correctly, keeps its mean').toEqual([]);
  }, TIMEOUT);
});
