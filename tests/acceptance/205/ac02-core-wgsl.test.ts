import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, answered, assetsOf, canonicalOf, checkCall, graphOf, named, requireGpu, runGpu, shown, sourcePass, useBin, useDir, writeAsset,
  type JsonObject, type Planted,
} from './helpers.ts';
import { SECRET_IDENTIFIERS, SECRET_WGSL } from './fixtures.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const OPERATOR = 'ramp-in-the-subset';

function moduleOf(out: string, reply: JsonObject, what: string): string {
  return named(out, reply['wgsl'], 'wgsl', `${what}: the WGSL module in the pipeline cache`).toString('utf8');
}

function coreWgslFailures(planted?: Planted): string[] {
  const outSource = dir();
  const source = writeAsset(outSource, SECRET_WGSL, 'wgsl');
  const op = sourcePass(OPERATOR, {}, source);
  const lowered = answered(runGpu(gpu(), outSource, [checkCall(op, { assets: assetsOf(source) })], planted)[0], OPERATOR);
  if (lowered['outcome'] !== 'accepted') return [`${OPERATOR} is not accepted: ${shown(lowered['issues'], 600)}`];
  const fromSource = moduleOf(outSource, lowered, OPERATOR);
  const outGraph = dir();
  const handWritten = graphOf(canonicalOf(lowered, OPERATOR), op);
  handWritten['id'] = 'ramp-by-hand';
  const graph = answered(runGpu(gpu(), outGraph, [checkCall(handWritten)])[0], 'the hand-written graph of the same steps');
  if (graph['outcome'] !== 'accepted') return [`the hand-written graph of ${OPERATOR}'s steps is not accepted: ${shown(graph['issues'], 600)}`];
  const fromGraph = moduleOf(outGraph, graph, 'the hand-written graph');
  const failures: string[] = [];
  if (fromSource !== fromGraph) failures.push(`${OPERATOR}: the module in its pipeline cache (${String(lowered['wgsl'])}) is not, byte for byte, the module emitted for the hand-written graph of its steps (${String(graph['wgsl'])})`);
  const leaked = SECRET_IDENTIFIERS.filter((id) => new RegExp(`\\b${id}\\b`).test(fromSource));
  if (leaked.length) failures.push(`${OPERATOR}: the module in its pipeline cache holds identifiers from the source: ${leaked.join(', ')}`);
  return failures;
}

describe(`${AC[2]} only core-written WGSL runs`, () => {
  it(`${AC[2]} for a source whose ramp function is secret_ramp, the module in the pipeline cache equals, byte for byte, the module emitted for the hand-written graph of the same steps and holds no identifier from the source`, () => {
    requireGpu();
    const failures = coreWgslFailures();
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} the planted compile path source_to_naga, which hands the source to naga's backends, puts secret_ramp in the module and fails, naming the operator`, () => {
    requireGpu();
    const failures = coreWgslFailures('source_to_naga');
    expect(failures.length, 'the planted compile path source_to_naga fails the check, but the check found nothing wrong').toBeGreaterThan(0);
    expect(failures.some((f) => f.startsWith(`${OPERATOR}:`) && f.includes('secret_ramp')), `a failure names the operator and secret_ramp:\n${failures.join('\n')}`).toBe(true);
  }, TIMEOUT);
});
