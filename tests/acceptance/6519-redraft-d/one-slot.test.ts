import { expect, it } from 'vitest';
import { GAS, STEPPED_AT, TIMEOUT, brief, readsOfOneStep, slotRows, useDeepShow, useScratch, whyOf, type JsonObject } from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();

function expectFirstReplacedSecondApplied(firstValue: number, secondValue: number): void {
  const read = readsOfOneStep(bin(), scratch(), firstValue, secondValue);
  expect(read.presented['outcome'], `the yard is presented: ${brief(read.presented['issues'] ?? read.presented)}`).toBe('presented');
  const ours = read.entries.filter((e) => e.control === GAS && e.step === STEPPED_AT);
  expect(ours.map((e) => [e.seq, e.value]), `the track holds the two gas entries at step ${STEPPED_AT}, in the order played: ${brief(read.entries)}`).toEqual([[0, firstValue], [1, secondValue]]);
  const answered = (reply: JsonObject, which: string): JsonObject[] => {
    expect(reply['code'] ?? reply['error'], `the ${which} entry's read answers: ${brief(reply)}`).toBeUndefined();
    return slotRows(reply);
  };
  const first = answered(read.first, `first (gas ${firstValue})`);
  const second = answered(read.second, `second (gas ${secondValue})`);
  expect(first.length, `the first entry (gas ${firstValue}) reads the set of push.strength: ${brief(read.first)}`).toBeGreaterThan(0);
  expect(first.map((r) => [r['applied'], whyOf(r)]), `the first entry (gas ${firstValue}) reads replaced, never applied: ${brief(read.first)}`).toEqual(first.map(() => [false, 'replaced']));
  expect(second.length, `the second entry (gas ${secondValue}) reads the set of push.strength: ${brief(read.second)}`).toBeGreaterThan(0);
  expect(second.map((r) => r['applied']), `the second entry (gas ${secondValue}) reads applied, never replaced: ${brief(read.second)}`).toEqual(second.map(() => true));
}

it('#6519.3314d455 gas 3 then gas 7 in one step: the first reads replaced and the second applied', () => {
  expectFirstReplacedSecondApplied(3, 7);
}, TIMEOUT);

it('#6519.3314d455 gas 7 then gas 3 in one step: the first reads replaced and the second applied', () => {
  expectFirstReplacedSecondApplied(7, 3);
}, TIMEOUT);
