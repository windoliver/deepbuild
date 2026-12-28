import { existsSync, readFileSync } from 'node:fs';
import { afterAll, expect, test } from 'vitest';
import { AGENT_WORD, CHANGED_WORD, cleanup, COMMON_WORD, ERR, handleOf, makeWorld, QUERIES, WHOSE_WORD, type World } from '../1515/helpers.ts';
import { AC } from './criteria.ts';
import {
  BASE, findKey, FINDS, gained, GAINED, GOLDEN, GROWN, handlesIn, indexDeletedAndBuiltAgain, oneSessionIndexedInTwoSteps, searchKey, SEARCHES, type TwoSteps,
} from './suite.ts';

afterAll(cleanup, 120_000);

let made: Promise<{ w: World; two: TwoSteps }> | undefined;
const setUp = (): Promise<{ w: World; two: TwoSteps }> => (made ??= (async () => {
  const w = await makeWorld();
  return { w, two: await oneSessionIndexedInTwoSteps(w) };
})());

test(`${AC(6)} with one session indexed in two steps, each query of #1515's suite finds the messages of both steps`, async () => {
  const { two } = await setUp();
  expect(two.rows, `session ${GROWN} was indexed in two steps: ${two.firstRows} messages, then the ${GAINED.length} it gained`).toBe(two.firstRows + GAINED.length);
  const got = handlesIn(two.hits);
  const wanted: [string, string[]][] = [
    [searchKey({ repo: 'a', query: ERR }), [handleOf('E1', 'merr'), gained('mgain1')]],
    [searchKey({ repo: 'a', query: AGENT_WORD }), [gained('mgain3')]],
    [searchKey({ repo: 'a', query: CHANGED_WORD }), [gained('mgain3')]],
    [searchKey({ repo: 'a', query: WHOSE_WORD }), [gained('mgain3')]],
    [findKey([ERR]), [handleOf('E1', 'merr'), gained('mgain1')]],
    [findKey([QUERIES.part]), [gained('mgain1')]],
    [findKey([QUERIES.greek]), [gained('mgain2')]],
    [findKey([QUERIES.chinese]), [gained('mgain2')]],
    [findKey([COMMON_WORD]), [gained('mgain1')]],
  ];
  for (const [key, handles] of wanted) for (const handle of handles) expect(got[key], `${key} returns ${handle}`).toContain(handle);
  expect((got[searchKey({ repo: 'b', query: ERR })] ?? []).filter((handle) => handle.startsWith(`session:${GROWN}#`)), 'deep_search from repo B returns no message of repo A\'s session').toEqual([]);
}, 3_600_000);

test(`${AC(6)} deep_search and deep find return the hits the merge base returns, in the same order`, async () => {
  const { two } = await setUp();
  if (!existsSync(GOLDEN)) throw Error(`BLOCKED: fixtures/base-hits.json is missing: the merge base's hits are recorded once, at ${BASE}, by golden.test.ts (README, How to run); nothing is compared until then`);
  const golden = JSON.parse(readFileSync(GOLDEN, 'utf8')) as { base: string; hits: Record<string, string[]> };
  expect(golden.base, 'the hits were recorded at the issue\'s base commit').toBe(BASE);
  const got = handlesIn(two.hits);
  for (const key of [...SEARCHES.map(searchKey), ...FINDS.map(findKey)]) {
    if (!golden.hits[key]) throw Error(`BLOCKED: fixtures/base-hits.json holds no hits for "${key}"`);
    expect(got[key], `${key} returns the merge base's hits, in the same order`).toEqual(golden.hits[key]);
  }
}, 3_600_000);

test(`${AC(6)} deleting the index and building it again returns the same hits, in the same order`, async () => {
  const { w, two } = await setUp();
  const again = await indexDeletedAndBuiltAgain(w, two);
  for (const key of Object.keys(two.hits)) expect(again[key], `${key} after the index was deleted and built again`).toEqual(two.hits[key]);
}, 3_600_000);
