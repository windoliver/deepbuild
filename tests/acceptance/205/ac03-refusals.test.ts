import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, answered, assetsOf, checkCall, errorsOf, param, pngAsset, requireGpu, runGpu, shown, sourceCompute, sourcePass, textureAsset, useBin, useDir,
  writeAsset, type Asset, type JsonObject, type Planted,
} from './helpers.ts';
import { ATOMIC_LINE, ATOMIC_WGSL, BINDING_LINE, BINDING_WGSL, LOOP_COLUMN, LOOP_LINE, LOOP_WGSL, UNBOUNDED_LINE, UNBOUNDED_WGSL } from './fixtures.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();

interface Case { name: string; asset: Asset; op: JsonObject; code: string; line: number; column?: number; construct?: RegExp; assets?: JsonObject }

function cases(out: string): Case[] {
  const counts = pngAsset(out, 4, 4, () => [255, 255, 255, 255]);
  const loop = writeAsset(out, LOOP_WGSL, 'wgsl');
  const unbounded = writeAsset(out, UNBOUNDED_WGSL, 'wgsl');
  const binding = writeAsset(out, BINDING_WGSL, 'wgsl');
  const atomic = writeAsset(out, ATOMIC_WGSL, 'wgsl');
  return [
    { name: 'loop', asset: loop, op: sourcePass('loop', { v0: param('v0', 'f32', [0, 1], 0.5) }, loop), code: 'operator_source', line: LOOP_LINE, column: LOOP_COLUMN, construct: /\bloop\b/ },
    { name: 'unbounded', asset: unbounded, op: sourcePass('unbounded', { counts: textureAsset(counts) }, unbounded), code: 'operator_unbounded', line: UNBOUNDED_LINE },
    { name: 'binding', asset: binding, op: sourcePass('binding', {}, binding), code: 'operator_source', line: BINDING_LINE, construct: /binding/ },
    { name: 'atomic', asset: atomic, op: sourceCompute('atomic', {}, atomic, { counts: { storage: { type: 'u32', count: 2 } } }), code: 'operator_source', line: ATOMIC_LINE, construct: /atomicAdd/ },
  ].map((c) => ({ ...c, assets: assetsOf(counts, c.asset) }));
}

function refusalFailures(c: Case, reply: JsonObject | undefined): string[] {
  const r = answered(reply, `the source ${c.name}`);
  const where = `the source ${c.name} (${c.asset.sha})`;
  if (r['outcome'] !== 'refused') return [`${where} is ${String(r['outcome'])}, not refused with ${c.code} at line ${c.line}`];
  const found = errorsOf(r, c.code).filter((i) => i['line'] === c.line);
  if (!found.length) return [`${where} is refused, but not with ${c.code} at line ${c.line}: ${shown(r['issues'], 600)}`];
  const named = found.filter((i) => (c.column === undefined || i['column'] === c.column) && (c.construct === undefined || c.construct.test(String(i['construct'] ?? ''))));
  return named.length ? [] : [`${where} is refused with ${c.code} at line ${c.line}, but not at column ${c.column ?? 'any'} naming ${String(c.construct ?? 'its construct')}: ${shown(found, 600)}`];
}

function run(planted?: Planted): string[] {
  const out = dir();
  const all = cases(out);
  const replies = runGpu(gpu(), out, all.map((c) => checkCall(c.op, { assets: c.assets ?? {} })), planted);
  return all.flatMap((c, k) => refusalFailures(c, replies[k]));
}

describe(`${AC[3]} the subset's refusals name their line`, () => {
  it(`${AC[3]} loop at line 7 column 3 is operator_source naming loop, a for bound by a sampled n is operator_unbounded at its line, a binding of its own is operator_source naming the binding, and a read atomicAdd result is refused naming the builtin`, () => {
    requireGpu();
    const failures = run();
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} the planted front end loop_left_to_wgpu, which accepts the loop and leaves wgpu's loop bounding to end it, fails, naming the source`, () => {
    requireGpu();
    const failures = run('loop_left_to_wgpu');
    expect(failures.length, 'the planted front end loop_left_to_wgpu fails the check, but the check found nothing wrong').toBeGreaterThan(0);
    expect(failures.some((f) => f.startsWith('the source loop (')), `a failure names the loop source:\n${failures.join('\n')}`).toBe(true);
  }, TIMEOUT);
});
