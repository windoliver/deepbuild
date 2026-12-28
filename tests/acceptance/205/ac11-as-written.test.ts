import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, answered, assetsOf, canonicalOf, checkCall, floatsOf, objOr, referenceOf, requireGpu, runGpu, shown, sourcePass, useBin, useDir, writeAsset,
  type JsonObject, type JsonValue, type Planted,
} from './helpers.ts';
import { AS_WRITTEN_CLAMP_LINE, AS_WRITTEN_STATEMENT_LINES, AS_WRITTEN_WGSL } from './fixtures.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const SIZE: [number, number] = [64, 64];

function linesWithSteps(v: JsonValue | undefined, into = new Set<number>()): Set<number> {
  if (Array.isArray(v)) v.forEach((x) => linesWithSteps(x, into));
  else if (v !== null && typeof v === 'object') {
    if (typeof v['op'] === 'string' && typeof v['line'] === 'number') into.add(v['line']);
    Object.values(v).forEach((x) => linesWithSteps(x, into));
  }
  return into;
}

function asWrittenFailures(planted?: Planted): string[] {
  const out = dir();
  const source = writeAsset(out, AS_WRITTEN_WGSL, 'wgsl');
  const reply: JsonObject = answered(runGpu(gpu(), out, [checkCall(sourcePass('as-written', {}, source), { assets: assetsOf(source), reference: { size: SIZE }, as_written: true })], planted)[0], 'the source');
  if (reply['outcome'] !== 'accepted') return [`the source is ${String(reply['outcome'])}: ${shown(reply['issues'], 600)}`];
  const lowered = referenceOf(out, reply, 'the lowered graph');
  const written = objOr(reply['as_written']);
  const asWritten = floatsOf(out, written['gpu'], SIZE, 'the source run as written through naga');
  let over = 0;
  let first = '';
  for (let i = 0; i < lowered.data.length; i++) {
    const ref = asWritten.data[i]!;
    const codes = (Math.abs(lowered.data[i]! - ref) * 1023) / Math.max(1, Math.abs(ref));
    if (!(codes <= 1)) { over++; if (!first) first = `pixel ${Math.floor(i / 4)} channel ${i % 4}: lowered ${lowered.data[i]}, as written ${ref}`; }
  }
  if (!over) return [];
  const stepped = linesWithSteps(canonicalOf(reply, 'the source').steps);
  const bare = AS_WRITTEN_STATEMENT_LINES.filter((l) => !stepped.has(l));
  return [`the lowered graph is more than one 10-bit code from the source run as written at ${over} values (first ${first}); ${bare.length ? bare.map((l) => `line ${l}`).join(', ') : 'no line'} of the source lowered to no step`];
}

describe(`${AC[11]} the lowered graph matches the source run as written`, () => {
  it(`${AC[11]} in test code the source also runs as written through naga on the same GPU, and its lowered graph lands within one 10-bit code value of it`, () => {
    requireGpu();
    const failures = asWrittenFailures();
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[11]} the planted lowering drops_clamp, which drops a clamp from the source, fails, naming the line`, () => {
    requireGpu();
    const failures = asWrittenFailures('drops_clamp');
    expect(failures.length, 'the planted lowering drops_clamp fails the check, but the check found nothing wrong').toBeGreaterThan(0);
    expect(failures.some((f) => new RegExp(`\\bline ${AS_WRITTEN_CLAMP_LINE}\\b`).test(f)), `a failure names line ${AS_WRITTEN_CLAMP_LINE}:\n${failures.join('\n')}`).toBe(true);
  }, TIMEOUT);
});
