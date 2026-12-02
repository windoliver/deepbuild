import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, answered, assetsOf, checkCall, errorsOf, requireGpu, runGpu, shown, sourcePass, useBin, useDir, writeAsset, type JsonObject, type Planted } from './helpers.ts';
import { GLSL_REFUSALS, WHILE_LINE, type Refusal } from './fixtures.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();

function refusalFailures(r: Refusal, reply: JsonObject | undefined): string[] {
  const got = answered(reply, r.name);
  const at = `line ${r.lines.join(' or ')}`;
  if (got['outcome'] !== 'refused') return [`${at}: ${r.name} is ${String(got['outcome'])}, not refused with operator_source`];
  const named = errorsOf(got, 'operator_source').filter((i) => {
    const line = i['line'];
    const column = i['column'];
    const text = r.text.split('\n')[(typeof line === 'number' ? line : 0) - 1] ?? '';
    return typeof line === 'number' && r.lines.includes(line) && typeof column === 'number' && Number.isInteger(column) && column >= 1 && column <= text.length
      && r.construct.test(String(i['construct'] ?? ''));
  });
  return named.length ? [] : [`${at}: ${r.name} is refused, but no operator_source gives that line, a column on it and a construct naming ${String(r.construct)}: ${shown(got['issues'], 600)}`];
}

function run(planted?: Planted): string[] {
  const out = dir();
  const assets = GLSL_REFUSALS.map((r) => writeAsset(out, r.text, 'glsl'));
  const replies = runGpu(gpu(), out, GLSL_REFUSALS.map((r, k) => checkCall(sourcePass(`glsl-refusal-${k}`, r.inputs, assets[k]!, 'glsl'), { assets: assetsOf(assets[k]!) })), planted);
  return GLSL_REFUSALS.flatMap((r, k) => refusalFailures(r, replies[k]));
}

describe(`${AC[14]} GLSL refusals name the line`, () => {
  it(`${AC[14]} while, a for bound neither constant nor an input with a max of at most 64, an undeclared sampler or uniform, #extension, recursion and a derivative under divergent flow each raise operator_source {line, column, construct}`, () => {
    requireGpu();
    const failures = run();
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[14]} the planted front end while_as_64_trips, which turns while into a fixed 64-trip loop, fails, naming the line`, () => {
    requireGpu();
    const failures = run('while_as_64_trips');
    expect(failures.length, 'the planted front end while_as_64_trips fails the check, but the check found nothing wrong').toBeGreaterThan(0);
    expect(failures.some((f) => f.startsWith(`line ${WHILE_LINE}: while`)), `a failure names line ${WHILE_LINE}:\n${failures.join('\n')}`).toBe(true);
  }, TIMEOUT);
});
