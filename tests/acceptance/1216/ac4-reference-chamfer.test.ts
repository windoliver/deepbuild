import { describe, expect, it } from 'vitest';
import {
  AC, CHAMFER_KIND, FULL, HONEST, OFFSET, REBUILT_JOB, REFERENCE_SHA, STATUE, TIMEOUT, docId, isError, isObject, judge, mentions, none, numbers, rowLine, show,
  statue, useShow, useTemp, type Judgement, type JsonObject,
} from './helpers.ts';

const ID = AC.ac4;
const bin = useShow([FULL]);
const temp = useTemp();
const CHAMFER: JsonObject = { kind: CHAMFER_KIND, item: STATUE, reference: REFERENCE_SHA };
const TYPED = 0.012;

function rebuilt(accuracy: JsonObject): Judgement {
  const [j] = judge(bin(FULL), temp(), [{ doc: docId(41), document: statue(docId(41), 'photos', accuracy), checks: [HONEST, CHAMFER] }], { jobs: [REBUILT_JOB] });
  return j!;
}
function runValue(j: Judgement): number {
  const row = j.rows[1]!;
  const value = row.raw['value'];
  expect(typeof value === 'number' && [OFFSET, 2 * OFFSET].some((v) => Math.abs(value - v) <= 1e-4), `the ${CHAMFER_KIND} run against the reference holds its value in metres, ${OFFSET} m apart each way: ${rowLine(row)}`).toBe(true);
  return value as number;
}

describe(`${ID} a photo_rebuilt statue's accuracy is the reference_chamfer run's value`, () => {
  it(`${ID} the statue marked reference_chamfer with no typed value reads its accuracy from the run against the reference mesh`, () => {
    const j = rebuilt({ method: 'reference_chamfer' });
    const run = runValue(j);
    const honest = j.rows[0]!;
    const failures = honest.issues.filter((i) => isError(i) && mentions(i, STATUE)).map((i) => `the honest-numbers row raises an error on ${STATUE}: ${show(i)}`);
    const record = (Array.isArray(honest.raw['certainty']) ? honest.raw['certainty'] : []).filter(isObject).find((e) => e['item'] === STATUE);
    const accuracy = isObject(record?.['accuracy']) ? record['accuracy'] : null;
    if (!accuracy) failures.push(`the honest-numbers row records no certainty entry with an accuracy for ${STATUE}: ${show(honest.raw['certainty'] ?? null)}`);
    else {
      if (accuracy['method'] !== 'reference_chamfer') failures.push(`${STATUE}'s recorded method is ${show(accuracy['method'] ?? null)}, not reference_chamfer`);
      if (typeof accuracy['value'] !== 'number' || Math.abs(accuracy['value'] - run) > 1e-9) failures.push(`${STATUE}'s recorded accuracy is ${show(accuracy['value'] ?? null)}, not the run's ${run}`);
    }
    none(failures, "the statue's accuracy is the run's value");
  }, TIMEOUT);

  it(`${ID} a hand-typed accuracy of ${TYPED} m, more than 1 mm from the run's value, is refused, naming both`, () => {
    const j = rebuilt({ value: TYPED, method: 'reference_chamfer' });
    const run = runValue(j);
    const both = (i: JsonObject): boolean => mentions(i, STATUE) && numbers(i).some((n) => Math.abs(n - TYPED) <= 1e-9) && numbers(i).some((n) => Math.abs(n - run) <= 1e-6);
    const refused = j.rows.some((r) => r.issues.some((i) => isError(i) && both(i)));
    expect(refused, `an error on ${STATUE} names the typed ${TYPED} and the run's ${run}: ${j.rows.map(rowLine).join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
