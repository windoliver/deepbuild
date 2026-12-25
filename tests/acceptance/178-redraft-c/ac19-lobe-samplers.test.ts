import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { AC, TIMEOUT, failsNaming, inconclusive, none, runGpu, shown, str, tilde, useDir, useGpu, type JsonObject, type Planted } from '../178/helpers.ts';
import { alphaOf, microfacetReflection, poleLobe, roughRefraction, throughF32, tiltedHemisphere, tiltedLobe } from './closed-forms.ts';
import { CASES, ROUGHNESSES, VIEWS, f32Scale, judge, nameOf, standardError, tally, type Case, type Tally } from './judge.ts';
import { DRAWS, integrate, type Ask } from './quadrature.ts';

const MIRROR_WITHIN = 0.02;

function floatsOf(out: string, reply: JsonObject, field: string, length: number, what: string): Float32Array {
  expect(reply['code'], `${what} answered: ${tilde(shown(reply))}`).toBeUndefined();
  const file = readFileSync(join(out, `${str(reply[field], `${what}: ${field}`)}.f32`));
  expect(file.length, `${what}: ${field} holds ${length} f32`).toBe(length * 4);
  return new Float32Array(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
}
const lobeCall = (c: Case, fields: JsonObject): JsonObject => ({ call: 'final_lobe', lobe: c.lobe, roughness: c.roughness, view: c.view, ...fields });

interface Judged { open: string[]; distribution: string[]; mean: string[]; tallies: Tally[] }
function judged(bin: string, out: string, cases: Case[], planted?: Planted): Judged {
  const options = planted ? { planted } : {};
  const drawn = runGpu(bin, out, cases.map((c) => lobeCall(c, { mode: 'draw', count: DRAWS })), options);
  const tallies = cases.map((c, k) => tally(floatsOf(out, drawn[k]!, 'samples', DRAWS * 5, `${nameOf(c)} draws`)));
  const files = new Map<Float32Array, string>();
  const fileOf = (directions: Float32Array): string => {
    const known = files.get(directions);
    if (known) return known;
    const path = join(out, `directions-${files.size}.f32`);
    writeFileSync(path, new Uint8Array(directions.buffer)); files.set(directions, path);
    return path;
  };
  const evaluate = (asks: Ask[]): Float32Array[] => {
    const replies = runGpu(bin, out, asks.map(({ index, directions }) => lobeCall(cases[index]!, { mode: 'eval', directions: fileOf(directions) })), options);
    return asks.map(({ index, directions }, k) => floatsOf(out, replies[k]!, 'values', (directions.length / 3) * 2, `${nameOf(cases[index]!)} evaluated`));
  };
  const integrals = integrate(tallies.map((t, k) => ({ lightTolerance: standardError(t) / 2 + 1e-4 * Math.abs(t.mean) + Number.MIN_VALUE, grain: f32Scale(cases[k]!.roughness) })), evaluate);
  const verdicts = cases.map((c, k) => judge(c, tallies[k]!, integrals[k]!));
  const said = (field: 'open' | 'distribution' | 'mean'): string[] => verdicts.flatMap((v) => v[field] ?? []);
  return { open: said('open'), distribution: said('distribution'), mean: said('mean'), tallies };
}
function awayFromMirror(cases: Case[], tallies: Tally[]): string[] {
  return cases.flatMap((c, k) => {
    if (c.lobe !== 'specular' || c.roughness !== ROUGHNESSES[0]) return [];
    const [x, y, z] = tallies[k]!.toward; const angle = (c.view * Math.PI) / 180;
    const off = Math.hypot(x + Math.sin(angle), y, z - Math.cos(angle));
    return off <= MIRROR_WITHIN ? [] : [`${nameOf(c)} its draws average (${[x, y, z].map((v) => v.toFixed(3)).join(', ')}), ${off.toFixed(3)} from the view's mirror direction`];
  });
}

test(`${AC[19]}: the quadrature holds closed-form lobes as sharp as the sharpest lobe here, and steps inside a cell, far under what 10⁶ draws resolve and within the error it reports`, () => {
  const lobes = ROUGHNESSES.flatMap((roughness) => {
    const alpha = alphaOf(roughness); const reflected = 2 * alpha; const refracted = alpha / 3;
    return VIEWS.flatMap((view) => {
      const sine = Math.sin((view * Math.PI) / 180); const cosine = Math.cos((view * Math.PI) / 180);
      const heavy = view === 0 ? [poleLobe(1, reflected), poleLobe(-1, refracted)] : [tiltedLobe(cosine, reflected), tiltedLobe(-Math.sqrt(1 - (sine / 1.5) ** 2), refracted)];
      return [...heavy, microfacetReflection(roughness, view), roughRefraction(roughness, view, 1.5)].map((form) => ({ form, roughness }));
    });
  });
  const cases = [...lobes, { form: tiltedHemisphere(45), roughness: 1 }];
  const integrals = integrate(cases.map(({ roughness }) => ({ lightTolerance: 1e-4, grain: f32Scale(roughness) })), (asks) => asks.map(({ index, directions }) => throughF32(cases[index]!.form, directions)));
  const failures = cases.flatMap(({ form, roughness }, k) => {
    const g = integrals[k]!; const wrong: string[] = []; let shift = 0;
    if (!g.converged) wrong.push(`did not converge: ${g.why}`);
    for (const { name, mass, cells } of form.masses) {
      const off = DRAWS * (g.cells.slice(...cells).reduce((s, m) => s + m, 0) - mass);
      shift += off ** 2 / Math.max(5, DRAWS * mass);
      if (!(Math.abs(off) <= 0.2 * Math.sqrt(DRAWS * mass + 1))) wrong.push(`${name} is off by ${off.toPrecision(3)} draws of ${(DRAWS * mass).toPrecision(4)}`);
    }
    if (!(shift <= 0.2)) wrong.push(`its cells shift χ² by ${shift.toPrecision(3)}`);
    const off = Math.abs(g.total - form.total);
    if (!(off <= 2e-4)) wrong.push(`the total is ${g.total}, not ${form.total}`);
    if (!(off <= g.totalError + f32Scale(roughness))) wrong.push(`the total is ${off.toExponential(2)} off, and it reports ${g.totalError.toExponential(2)}`);
    if (!(Math.abs(g.light - form.light) <= 2e-4)) wrong.push(`the albedo is ${g.light}, not ${form.light}`);
    return wrong.map((w) => `${form.name}: ${w}`);
  });
  none(failures, 'the quadrature against closed forms');
}, TIMEOUT);

describe("the final's GPU sampler", () => {
  const gpu = useGpu();
  const folder = useDir();

  test(`${AC[19]}: every lobe's GPU draws follow the pdf it reports and average to its albedo, for 6 lobes at 3 roughnesses and 3 views`, () => {
    const r = judged(gpu(), folder(), CASES);
    const failures = [...awayFromMirror(CASES, r.tallies), ...r.distribution, ...r.mean];
    if (failures.length > 0) none([...failures, ...r.open.map((o) => `INCONCLUSIVE ${o}`)], 'the lobe samplers');
    if (r.open.length > 0) inconclusive(r.open.join('; '));
  }, TIMEOUT);

  test(`${AC[19]}: a planted specular pdf without its 1 ÷ (4 |v·h|) Jacobian fails at every roughness and view, naming each`, () => {
    const cases = CASES.filter((c) => c.lobe === 'specular');
    const r = judged(gpu(), folder(), cases, 'specular_pdf_without_jacobian');
    if (r.open.length > 0) inconclusive(r.open.join('; '));
    failsNaming(r.distribution, cases.map(nameOf), 'a specular pdf without its Jacobian');
  }, TIMEOUT);

  test(`${AC[19]}: a planted fiber sampler that draws uniformly on the sphere keeps its mean and fails χ² at every roughness and view, naming each`, () => {
    const cases = CASES.filter((c) => c.lobe === 'fiber');
    const r = judged(gpu(), folder(), cases, 'fiber_draws_uniform_sphere');
    if (r.open.length > 0) inconclusive(r.open.join('; '));
    none(r.mean, "the uniform fiber sampler's mean");
    failsNaming(r.distribution, cases.map(nameOf), 'a fiber sampler that draws uniformly');
  }, TIMEOUT);
});
