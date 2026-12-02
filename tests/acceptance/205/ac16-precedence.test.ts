import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, answered, assetsOf, checkCall, errorsOf, requireGpu, runGpu, shown, sourcePass, useBin, useDir, writeAsset, type JsonObject, type Planted } from './helpers.ts';
import { ABC_INPUTS, MIXED_LINE, precedenceWgsl } from './fixtures.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();

const MIXED = [['&', '+'], ['&', '|'], ['^', '<<']] as const;
const MUL = 1, ADD = 2, SHIFT = 4, REL = 8, AND = 16, XOR = 32, OR = 64;
const PRECEDES: Record<number, number> = { [MUL]: MUL | ADD | REL, [ADD]: MUL | ADD | REL, [SHIFT]: REL, [REL]: MUL | ADD | SHIFT, [AND]: AND, [XOR]: XOR, [OR]: OR };
const OPERATORS: Record<string, number> = {
  '*': MUL, '/': MUL, '%': MUL, '+': ADD, '-': ADD, '<<': SHIFT, '>>': SHIFT, '<': REL, '>': REL, '<=': REL, '>=': REL, '==': REL, '!=': REL, '&': AND, '^': XOR, '|': OR,
};
const PAIRS = Object.keys(OPERATORS).flatMap((a) => Object.keys(OPERATORS).map((b) => [a, b] as const)).filter(([a, b]) => !(a === '<' && ['>', '>=', '>>'].includes(b)));
const valid = (a: string, b: string): boolean => (PRECEDES[OPERATORS[a]!]! & OPERATORS[b]!) !== 0;

function check(exprs: string[], planted?: Planted): JsonObject[] {
  const out = dir();
  const sources = exprs.map((e) => writeAsset(out, precedenceWgsl(e), 'wgsl'));
  return runGpu(gpu(), out, sources.map((s, k) => checkCall(sourcePass(`precedence-${k}`, ABC_INPUTS, s, 'wgsl', { origin: 'pack' }), { assets: assetsOf(s) })), planted)
    .map((r, k) => answered(r, exprs[k]!));
}

function mixedFailures(replies: JsonObject[]): string[] {
  return MIXED.flatMap(([x, y], k) => {
    const r = replies[k]!;
    const named = errorsOf(r, 'operator_source').filter((i) => i['line'] === MIXED_LINE && String(i['construct'] ?? '').includes(x) && String(i['construct'] ?? '').includes(y));
    return named.length ? [] : [`line ${MIXED_LINE}: a ${x} b ${y} c is ${String(r['outcome'])}, not refused with operator_source naming ${x} and ${y} unparenthesized: ${shown(r['issues'] ?? null, 400)}`];
  });
}

describe(`${AC[16]} the subset refuses by line what the WGSL spec refuses`, () => {
  it(`${AC[16]} a pack operator with let m = a & b + c; on line 7 is refused with operator_source at line 7 naming & and +, as are a & b | c and a ^ b << c, while (a & b) + c lowers; and every pair of binary operators follows the spec's precedence table`, () => {
    requireGpu();
    const replies = check([...MIXED.map(([x, y]) => `a ${x} b ${y} c`), '(a & b) + c']);
    const failures = mixedFailures(replies);
    expect(failures, failures.join('\n')).toEqual([]);
    expect(replies[3]!['outcome'], `(a & b) + c lowers and checks: ${shown(replies[3]!['issues'] ?? null)}`).toBe('accepted');
    const pairs = check(PAIRS.map(([a, b]) => `a ${a} b ${b} c`));
    const wrong = PAIRS.flatMap(([a, b], k) => {
      const r = pairs[k]!;
      if (valid(a, b)) return r['outcome'] === 'accepted' ? [] : [`a ${a} b ${b} c is valid WGSL but ${String(r['outcome'])}: ${shown(r['issues'] ?? null, 300)}`];
      return r['outcome'] === 'refused' && errorsOf(r).some((i) => i['line'] === MIXED_LINE) ? [] : [`a ${a} b ${b} c needs parentheses but is ${String(r['outcome'])} with no error at line ${MIXED_LINE}`];
    });
    expect(wrong, wrong.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[16]} the planted lowering precedence_from_parse, which takes the front end's parse alone, accepts all three and fails, naming the line`, () => {
    requireGpu();
    const failures = mixedFailures(check(MIXED.map(([x, y]) => `a ${x} b ${y} c`), 'precedence_from_parse'));
    expect(failures.length, 'the planted lowering precedence_from_parse fails the check, but the check found nothing wrong').toBe(3);
    expect(failures.every((f) => f.startsWith(`line ${MIXED_LINE}:`) && f.includes(' is accepted')), `each failure names line ${MIXED_LINE} and an accepted source:\n${failures.join('\n')}`).toBe(true);
  }, TIMEOUT);
});
