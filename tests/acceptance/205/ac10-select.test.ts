import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, answered, assetsOf, canonicalOf, channel, checkCall, linesOf, objOr, passOp, referenceOf, requireGpu, runGpu, shown, sourcePass, useBin, useDir,
  writeAsset, type Planted,
} from './helpers.ts';
import { IF_LINE, SELECT_A, SELECT_B, SELECT_GRAPH, SELECT_WGSL, selectInputs } from './fixtures.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const SIZE: [number, number] = [4, 4];
const XS = [{ x: 0.75, want: SELECT_A, arm: 'a' }, { x: 0.25, want: SELECT_B, arm: 'b' }];

function selectFailures(planted?: Planted): string[] {
  const out = dir();
  const source = writeAsset(out, SELECT_WGSL, 'wgsl');
  const extra = { assets: assetsOf(source), reference: { size: SIZE } };
  const calls = XS.flatMap(({ x }) => [
    checkCall(sourcePass(`if-else-${x}`, selectInputs(x), source), extra),
    checkCall(passOp(`select-by-hand-${x}`, selectInputs(x), SELECT_GRAPH), { reference: { size: SIZE } }),
  ]);
  const replies = runGpu(gpu(), out, calls, planted);
  const failures: string[] = [];
  XS.forEach(({ x, want, arm }, k) => {
    const lowered = answered(replies[2 * k], `the if/else source at x = ${x}`);
    const byHand = answered(replies[2 * k + 1], `the hand-written select at x = ${x}`);
    if (lowered['outcome'] !== 'accepted' || byHand['outcome'] !== 'accepted') {
      failures.push(`at x = ${x}: the source is ${String(lowered['outcome'])} and the hand-written graph ${String(byHand['outcome'])}: ${shown([lowered['issues'] ?? null, byHand['issues'] ?? null], 600)}`);
      return;
    }
    const lines = linesOf(canonicalOf(lowered, `the if/else source at x = ${x}`), 'select@1');
    const at = lines.length ? `line ${lines.join(', ')}` : `line ${IF_LINE}, which lowered to no select`;
    const got = referenceOf(out, lowered, `the if/else source at x = ${x}`);
    const wrong: string[] = [];
    for (let y = 0; y < SIZE[1]; y++) for (let px = 0; px < SIZE[0]; px++) {
      const v = [0, 1, 2, 3].map((c) => channel(got, px, y, c));
      if (v.some((c, i) => !Object.is(c, Math.fround(want[i]!)))) wrong.push(`(${px}, ${y}) ${JSON.stringify(v)}`);
    }
    if (wrong.length) failures.push(`${at}: at x = ${x} the lowered select returns ${wrong[0]}, not ${arm} = ${JSON.stringify(want)}, at ${wrong.length} pixels`);
    if (objOr(lowered['reference'])['gpu'] !== objOr(byHand['reference'])['gpu']) failures.push(`${at}: at x = ${x} the lowered graph's pixels are not bit for bit the hand-written select's`);
    if (!lines.includes(IF_LINE)) failures.push(`line ${IF_LINE}: the if/else lowers to no select step at its line (select steps at ${JSON.stringify(lines)})`);
  });
  return failures;
}

describe(`${AC[10]} if and else lower to select`, () => {
  it(`${AC[10]} if (x > 0.5) { c = a; } else { c = b; } lowers to a select that returns a at x = 0.75 and b at 0.25, bit for bit as the hand-written graph`, () => {
    requireGpu();
    const failures = selectFailures();
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[10]} the planted lowering select_arms_swapped, which passes the arms in select(f, t, cond) order swapped, returns b at 0.75 and fails, naming the line`, () => {
    requireGpu();
    const failures = selectFailures('select_arms_swapped');
    expect(failures.length, 'the planted lowering select_arms_swapped fails the check, but the check found nothing wrong').toBeGreaterThan(0);
    expect(failures.some((f) => f.startsWith(`line ${IF_LINE}`) && f.includes('x = 0.75')), `a failure names line ${IF_LINE} at x = 0.75:\n${failures.join('\n')}`).toBe(true);
  }, TIMEOUT);
});
