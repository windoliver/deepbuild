import { describe, expect, it } from 'vitest';
import {
  CAPTION, CRITERION, MIN, PATCH_OPS, TIMEOUT, arr, contrastRatio, isObject, issuesOf, readingsOf, roleColor, show, signBoard,
  useEvidence, useShow, verdictOf, type JsonValue,
} from './helpers.ts';

const bin = useShow();
const evidence = useEvidence();
const GROUND = roleColor('ground');

describe(`${CRITERION} text under 4.5:1`, () => {
  it(`${CRITERION} a sign line at 3.54:1 on its ground fails render.contrast, naming it with a code and a fix as patch ops to a role past 4.5:1`, () => {
    const expected = contrastRatio(roleColor('muted'), GROUND);
    expect(expected, 'the planted line reads between 3:1 and 4.5:1 by WCAG 2').toBeGreaterThan(3);
    expect(expected).toBeLessThan(MIN);
    const row = verdictOf(bin(), evidence(), signBoard('muted'), 'the planted fault');
    expect(row['result'], `the line under 4.5:1 fails the requirement: ${show(row, 3000)}`).toBe('FAIL');
    const readings = readingsOf(row, CAPTION);
    expect(readings.length, `the check reports the line's ratio: ${show(row['results'] ?? null)}`).toBeGreaterThan(0);
    for (const r of readings) {
      expect(Number(r['ratio']), `the reported ratio is the WCAG 2 ratio of the line's fill on its ground: ${show(r)}`).toBeCloseTo(expected, 2);
    }
    const faults = issuesOf(row).filter((i) => i['severity'] === 'error' && i['check'] === 'render.contrast' && Array.isArray(i['ids']) && i['ids'].includes(CAPTION));
    expect(faults.length, `render.contrast raises an error naming ${CAPTION}: ${show(issuesOf(row) as JsonValue[], 3000)}`).toBe(1);
    const fault = faults[0]!;
    expect(typeof fault['code'] === 'string' && fault['code'] !== '', `the fault carries its code: ${show(fault)}`).toBe(true);
    const ops = arr(fault['fix_ops'], `the fault's fix as patch ops: ${show(fault)}`);
    expect(ops.length, 'the fix has at least one patch op').toBeGreaterThan(0);
    for (const op of ops) {
      expect(isObject(op) && PATCH_OPS.includes(op['op'] as (typeof PATCH_OPS)[number]), `each fix op is a patch op: ${show(op)}`).toBe(true);
    }
    const sets = ops.filter((op) => isObject(op) && op['op'] === 'set' && op['id'] === CAPTION && typeof op['value'] === 'string');
    expect(sets.length, `the fix sets the line's fill to a role: ${show(ops)}`).toBeGreaterThan(0);
    for (const op of sets) {
      if (!isObject(op)) continue;
      const role = String(op['value']);
      expect(contrastRatio(roleColor(role), GROUND), `the role ${role} the fix names reads at least 4.5:1 on the ground by WCAG 2`).toBeGreaterThanOrEqual(MIN);
    }
  }, TIMEOUT);

  it(`${CRITERION} the sign line's clean twin at 4.95:1 on the same ground passes render.contrast at its WCAG 2 ratio`, () => {
    const expected = contrastRatio(roleColor('quiet'), GROUND);
    expect(expected, 'the clean twin reads between 4.5:1 and 7:1 by WCAG 2').toBeGreaterThanOrEqual(MIN);
    expect(expected).toBeLessThan(7);
    const row = verdictOf(bin(), evidence(), signBoard('quiet'), 'the clean twin');
    const raised = issuesOf(row).filter((i) => i['severity'] === 'error' || i['severity'] === 'warning');
    expect(raised, `the clean twin raises nothing: ${show(raised as JsonValue[], 3000)}`).toEqual([]);
    expect(row['result'], `the clean twin passes the requirement: ${show(row, 3000)}`).toBe('PASS');
    const readings = readingsOf(row, CAPTION);
    expect(readings.length, `the check reports the line's ratio: ${show(row['results'] ?? null)}`).toBeGreaterThan(0);
    for (const r of readings) {
      expect(Number(r['ratio']), `the reported ratio is the WCAG 2 ratio of the line's fill on its ground: ${show(r)}`).toBeCloseTo(expected, 2);
    }
  }, TIMEOUT);
});
