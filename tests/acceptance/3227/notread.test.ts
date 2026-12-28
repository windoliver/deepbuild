import { describe, it } from 'vitest';
import {
  SHELF, SHELF_CLAIM, SHELF_REVIEW, TIMEOUT, arr, asksOf, brief, caught, isObject, kitOf, kitRun, kitRunOf, missesCategory, none, proof, reply,
  requireMetal, reviewKit, rowOf, run, same, scenarioOf, shelfClaim, tableFailures, useFolders, useShow, verdict, type JsonObject, type Kit,
} from './helpers.ts';

const ID = '#3227.765265f0';
const PLANT = 'keeps_not_read';
const show = useShow();
const folder = useFolders();

let kept: Kit | undefined;
function listing(): Kit {
  kept ??= kitOf(run(show(), scenarioOf(folder(), { calls: [reviewKit()] }))[0]!, 'review_kit');
  return kept;
}

function laterReview(planted?: string): string[] {
  const kit = listing();
  const out = run(show(), scenarioOf(folder(), {
    docs: SHELF(), claims: shelfClaim(), calls: [kitRun(), verdict(SHELF_CLAIM)], planted,
    model: { kit: missesCategory(kit, 'wrong_material'), replies: [reply([{ category: 'wrong_material', item: 7 }])] },
  }));
  const r = kitRunOf(out[0]!, 'kit_run, a stub missing every wrong_material plant');
  const failures = tableFailures(r, (c) => (c === 'wrong_material' ? { hit: 0, status: 'not_read' } : {}), 'a stub missing every wrong_material plant');
  if (!r.notRead.includes('wrong_material')) failures.push(`the kit run's not_read ${brief(r.notRead)} doesn't list wrong_material`);
  const v = out[1]!;
  const what = 'the later review of the shelf';
  const row = rowOf(v, SHELF_REVIEW, what);
  const reading = row.raw['reading'];
  if (!isObject(reading)) return [...failures, `${what}: the row carries no reading: ${brief(row.raw)}`];
  const views = Array.isArray(reading['id_views']) ? reading['id_views'].filter(isObject) : [];
  const numbers = views[0] && Array.isArray(views[0]['numbers']) ? views[0]['numbers'].filter(isObject) : [];
  if (!numbers.some((x) => x['n'] === 7)) failures.push(`${what}: the ID view lists no item 7, so the observation would drop for another reason: ${brief(numbers)}`);
  const observations = arr(reading['observations'], `${what}: reading.observations`).filter(isObject);
  const kept = observations.filter((o) => o['category'] === 'wrong_material');
  if (kept.length) failures.push(`${what}: the reading keeps the not_read category wrong_material's observation on item 7: ${brief(kept)}`);
  if (reading['dropped'] !== 1) failures.push(`${what}: dropped reads ${brief(reading['dropped'])}, not 1 for the wrong_material observation on item 7`);
  if (!same(reading['not_read'], ['wrong_material'])) failures.push(`${what}: the reading lists ${brief(reading['not_read'])} as not read, not wrong_material`);
  const taste = asksOf(v).filter((a) => a['kind'] === 'taste');
  if (taste.length) failures.push(`${what}: a taste ask opens on the wrong_material observation: ${brief(taste)}`);
  if (row.result === 'PASS') failures.push(`${what}: the row passes on a reading`);
  proof(`the later review${planted ? ` under ${planted}` : ''}`, { not_read: reading['not_read'] ?? null, dropped: reading['dropped'] ?? null, observations: observations as JsonObject[] });
  return failures;
}

describe(`${ID} a category a reviewer misses is not_read, and its observation in a later review is dropped and counted`, () => {
  it(`AC3 ${ID} with a stub that misses every wrong_material plant, wrong_material is not_read and its observation on item 7 is dropped and counted, listed as not read, with no taste ask`, () => {
    requireMetal('the kit run and the shelf');
    none(laterReview(), 'wrong_material is not_read and its observation is dropped and counted');
  }, TIMEOUT);

  it(`AC3 ${ID} a planted review that keeps a not_read observation fails, naming wrong_material`, () => {
    requireMetal('the kit run and the shelf');
    caught(laterReview(PLANT), PLANT, 'wrong_material', 'the later review');
  }, TIMEOUT);
});
