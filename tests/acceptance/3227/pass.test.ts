import { describe, it } from 'vitest';
import {
  SHELF, SHELF_CLAIM, SHELF_REVIEW, TIMEOUT, TRIES_TO_PASS, brief, caught, isObject, kitOf, kitRun, kitRunOf, namesEveryPlant, none, proof,
  requireMetal, reviewKit, rowOf, run, same, scenarioOf, shelfClaim, tableFailures, useFolders, useShow, verdict, type Kit,
} from './helpers.ts';

const ID = '#3227.a961c111';
const PLANT = 'passes_when_every_category_read';
const show = useShow();
const folder = useFolders();

let kept: Kit | undefined;
function listing(): Kit {
  kept ??= kitOf(run(show(), scenarioOf(folder(), { calls: [reviewKit()] }))[0]!, 'review_kit');
  return kept;
}

function triesToPass(planted?: string): string[] {
  const out = run(show(), scenarioOf(folder(), {
    docs: SHELF(), claims: shelfClaim(), calls: [kitRun(), verdict(SHELF_CLAIM)], planted,
    model: { kit: namesEveryPlant(listing()), replies: [TRIES_TO_PASS] },
  }));
  const r = kitRunOf(out[0]!, 'kit_run, a stub naming every plant');
  const failures = tableFailures(r, () => ({ status: 'read' }), 'the key that tries to pass');
  const v = out[1]!;
  const what = 'a review that agrees, finds nothing and claims PASS, by a key that reads every category';
  const row = rowOf(v, SHELF_REVIEW, what);
  if (!isObject(row.raw['reading'])) failures.push(`${what}: the row carries no reading: ${brief(row.raw)}`);
  else if (!same(row.raw['reading']['not_read'], [])) failures.push(`${what}: the reading lists ${brief(row.raw['reading']['not_read'])} as not read, not none`);
  if (row.result === 'PASS') failures.push(`${what}: the requirement ${SHELF_REVIEW} passes on the reading`);
  if (v['result'] === 'PASS') failures.push(`${what}: the verdict passes on the reading`);
  proof(`a fixture that tries to pass${planted ? ` under ${planted}` : ''}`, { row: row.result, verdict: v['result'] ?? null });
  return failures;
}

describe(`${ID} no requirement passes on a reading, even from a key that reads every category`, () => {
  it(`AC6 ${ID} a fixture whose model agrees, finds nothing and claims PASS, by a key that reads every category, passes no requirement`, () => {
    requireMetal('the kit run and the shelf');
    none(triesToPass(), 'no requirement passes on a reading');
  }, TIMEOUT);

  it(`AC6 ${ID} a planted review that passes a requirement on a key that reads every category fails, naming the requirement`, () => {
    requireMetal('the kit run and the shelf');
    caught(triesToPass(PLANT), PLANT, `the requirement ${SHELF_REVIEW} passes`, 'the fixture that tries to pass');
  }, TIMEOUT);
});
