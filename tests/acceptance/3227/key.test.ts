import { describe, expect, it } from 'vitest';
import {
  MODEL, PROMPT, PROMPT_ONE_CHAR_CHANGED, SHELF, SHELF_CLAIM, SHELF_REVIEW, TIMEOUT, VERSION, asksOf, brief, caught, isObject, kitOf, kitRun,
  kitRunOf, namesEveryPlant, none, proof, reply, requireMetal, reviewKit, rowOf, run, scenarioOf, sha256, shelfClaim, useFolders, useShow,
  verdict, type JsonObject, type Kit,
} from './helpers.ts';

const ID = '#3227.aa24585d';
const PLANT = 'reads_unqualified';
const show = useShow();
const folder = useFolders();
const DOUBT = reply([{ category: 'framing', item: 1 }], 'doubt');
const keyName = (prompt: string): string => `${MODEL} ${VERSION} with prompt ${sha256(prompt)}`;

function review(evidence: string, prompt: string, planted?: string): JsonObject {
  return run(show(), scenarioOf(evidence, { docs: SHELF(), claims: shelfClaim(), calls: [verdict(SHELF_CLAIM)], planted, model: { prompt, replies: [DOUBT] } }))[0]!;
}

function unqualified(v: JsonObject, prompt: string, what: string): { failures: string[]; key: JsonObject | null } {
  const failures: string[] = [];
  const named = keyName(prompt);
  const row = rowOf(v, SHELF_REVIEW, what);
  const entry = row.blocked.find((b) => b['code'] === 'unqualified');
  const key = entry && isObject(entry['key']) ? entry['key'] : null;
  if (row.result !== 'BLOCKED' || !key) failures.push(`${what}: the key ${named} has no kit run, and its row is ${row.result}, not BLOCKED unqualified naming the key: ${brief(row.raw)}`);
  if (key && (key['model'] !== MODEL || key['version'] !== VERSION || key['prompt'] !== sha256(prompt))) failures.push(`${what}: the unqualified key ${brief(key)} is not ${named}`);
  if ('reading' in row.raw) failures.push(`${what}: the key ${named} has no kit run, and its row gives a reading: ${brief(row.raw['reading'], 600)}`);
  const asks = asksOf(v);
  if (asks.length) failures.push(`${what}: the key ${named} has no kit run, and the verdict opens an ask: ${brief(asks)}`);
  return { failures, key };
}

describe(`${ID} a key with no kit run is unqualified, and a changed prompt is a new key`, () => {
  it(`AC5 ${ID} a key with no kit run returns unqualified with no reading and no ask, and the same model with one character of its prompt changed is unqualified again`, () => {
    requireMetal('the kit run and the shelf');
    const first = unqualified(review(folder(), PROMPT), PROMPT, 'a review by a key that never ran the kit');
    none(first.failures, 'a key with no kit run is unqualified');

    const kit: Kit = kitOf(run(show(), scenarioOf(folder(), { calls: [reviewKit()] }))[0]!, 'review_kit');
    const evidence = folder();
    const ran = kitRunOf(run(show(), scenarioOf(evidence, { calls: [kitRun()], model: { kit: namesEveryPlant(kit) } }))[0]!, 'kit_run');
    expect(ran.key['sha256'], 'the key that ran the kit is the key the first review named unqualified').toBe(first.key?.['sha256']);

    const qualified = rowOf(review(evidence, PROMPT), SHELF_REVIEW, 'a review by the key that ran the kit');
    expect(isObject(qualified.raw['reading']), `a review by the key that ran the kit, in a later process, gives a reading: ${brief(qualified.raw)}`).toBe(true);

    const changed = unqualified(review(evidence, PROMPT_ONE_CHAR_CHANGED), PROMPT_ONE_CHAR_CHANGED, 'a review by the same model, one character of its prompt changed');
    none(changed.failures, 'one character of the prompt changed is a new key, unqualified');
    expect(changed.key?.['sha256'], 'the changed prompt names another key').not.toBe(ran.key['sha256']);
    proof('unqualified keys', { never_ran: first.key, ran: ran.key, prompt_changed: changed.key });
  }, TIMEOUT);

  it(`AC5 ${ID} a planted review that reads with an unqualified key fails, naming the key`, () => {
    requireMetal('the shelf');
    const { failures } = unqualified(review(folder(), PROMPT, PLANT), PROMPT, `a review by a key that never ran the kit, under ${PLANT}`);
    caught(failures, PLANT, keyName(PROMPT), 'a review by an unqualified key');
  }, TIMEOUT);
});
