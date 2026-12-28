import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, answered, assetsOf, canonicalOf, checkCall, errorsOf, param, pngAsset, requireGpu, runGpu, shown, sourceMaterial, stepsNamed, textureAsset,
  useBin, useDir, writeAsset, type Asset, type JsonObject, type Planted,
} from './helpers.ts';
import { PARALLAX_GRAD_WGSL, PARALLAX_IMPLICIT_WGSL, SAMPLE_LINE } from './fixtures.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();

const parallax = (id: string, source: Asset, height: Asset): JsonObject =>
  sourceMaterial(id, { height: textureAsset(height), depth: param('depth', 'f32', [0, 1], 0.5) }, source);

function implicitFailures(reply: JsonObject | undefined): string[] {
  const r = answered(reply, 'the loop with textureSample');
  if (r['outcome'] !== 'refused') return [`the loop that breaks on its height and calls textureSample at line ${SAMPLE_LINE} is ${String(r['outcome'])}`];
  const rule = errorsOf(r, 'operator_kind_rule').filter((i) => i['line'] === SAMPLE_LINE && typeof i['step'] === 'string' && i['step'] !== '');
  return rule.length ? [] : [`the loop with textureSample is refused, but not with operator_kind_rule naming line ${SAMPLE_LINE} and its sample step: ${shown(r['issues'], 600)}`];
}

function run(planted?: Planted): JsonObject[] {
  const out = dir();
  const height = pngAsset(out, 32, 32, (x, y) => { const v = Math.round(((x * 7 + y * 3) % 32) * 8); return [v, v, v, 255]; });
  const implicit = writeAsset(out, PARALLAX_IMPLICIT_WGSL, 'wgsl');
  const grad = writeAsset(out, PARALLAX_GRAD_WGSL, 'wgsl');
  const assets = { assets: assetsOf(height, implicit, grad) };
  return runGpu(gpu(), out, [checkCall(parallax('parallax-implicit', implicit, height), assets), checkCall(parallax('parallax-grad', grad, height), assets)], planted);
}

describe(`${AC[7]} the subset meets the derivative rule by line`, () => {
  it(`${AC[7]} a fixed-count loop that breaks on its height and calls textureSample at line 9 is operator_kind_rule naming line 9 and the sample step; with textureSampleGrad and gradients taken before the loop it lowers to sample_grad and checks`, () => {
    requireGpu();
    const [implicit, grad] = run();
    const failures = implicitFailures(implicit);
    expect(failures, failures.join('\n')).toEqual([]);
    const g = answered(grad, 'the loop with textureSampleGrad');
    expect(g['outcome'], `the textureSampleGrad source checks: ${shown(g['issues'])}`).toBe('accepted');
    const c = canonicalOf(g, 'the textureSampleGrad source');
    const repeats = stepsNamed(c.steps as JsonObject[], 'repeat@1');
    expect(repeats.length, `the for loop lowers to a repeat: ${shown(c.steps, 800)}`).toBeGreaterThan(0);
    expect(repeats.some((r) => JSON.stringify(r).includes('stop_if')), 'its break lowers to the repeat\'s stop_if').toBe(true);
    expect(stepsNamed(c.steps as JsonObject[], 'sample_grad@1').map((s) => s['line']), `textureSampleGrad at line ${SAMPLE_LINE} lowers to sample_grad`).toContain(SAMPLE_LINE);
  }, TIMEOUT);

  it(`${AC[7]} the planted check no_divergence_rule, which leaves the case to naga, refuses the first source at operator_compile with no line and fails`, () => {
    requireGpu();
    const reply = answered(run('no_divergence_rule')[0], 'the loop with textureSample under the plant');
    expect(errorsOf(reply, 'operator_compile').filter((i) => i['line'] === undefined), `the plant leaves the case to naga, which refuses it at operator_compile with no line: ${shown(reply['issues'] ?? null, 600)}`).not.toEqual([]);
    const failures = implicitFailures(reply);
    expect(failures.length, 'the planted check no_divergence_rule fails the check, but the check found nothing wrong').toBeGreaterThan(0);
  }, TIMEOUT);
});
