import { afterEach, expect, it } from 'vitest';
import { AC1, AC2, PLANT, cleanup, failureOf, judgeRecord, judgeSuggestion, plantedRework, tell, type Story } from './helpers.ts';

afterEach(cleanup, 60_000);

let story: Promise<Story> | undefined;
const theStory = (): Promise<Story> => (story ??= tell());

it(`${AC2} on a fixture repo, a closed task with one rework keeps one fix record with all five fields, each citing a record handle`, async () => {
  judgeRecord(await theStory());
}, 900_000);

it(`${AC1} a check suggested to repo B's task from repo A's fix record names that record and the condition it depends on`, async () => {
  judgeSuggestion(await theStory());
}, 900_000);

it(`${AC2} (wrong program) a planted recorder that leaves out the proving check (DEEP_HUB_PLANT=${PLANT}) fails, naming the task`, async () => {
  const planted = await plantedRework();
  const failure = await failureOf(() => judgeRecord(planted));
  expect(failure, `${AC2} the planted recorder's fix record must fail the judgment: it passed`).not.toBeNull();
  expect(failure, `${AC2} the planted recorder fails at its missing proving check, naming the task ${planted.ref}`).toContain(planted.ref);
  expect(failure, `${AC2} the planted recorder fails at its missing proving check, naming proving_check`).toContain('proving_check');
}, 900_000);
