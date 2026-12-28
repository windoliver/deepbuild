import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { cleanup, makeWorld } from '../1515/helpers.ts';
import { REPO } from '../26/helpers.ts';
import { BASE, findKey, FINDS, GOLDEN, handlesIn, oneSessionIndexedInTwoSteps, searchKey, SEARCHES } from './suite.ts';

afterAll(cleanup, 120_000);

test.runIf(process.env.DH3476_GOLDEN === 'write')(`records the merge base's hits for every query of #1515's suite, with one session indexed in two steps, at ${BASE.slice(0, 9)}`, async () => {
  const git = (...args: string[]): string => execFileSync('git', args, { cwd: REPO, encoding: 'utf8' }).trim();
  expect(git('merge-base', 'HEAD', BASE), `the hits are recorded only on the base commit ${BASE}`).toBe(BASE);
  expect(git('diff', '--name-only', BASE, '--', 'packages', 'crates', 'adapters'), 'the hits are recorded only with the code as the base has it, committed or not').toBe('');
  expect(git('status', '--porcelain', '--', 'packages', 'crates', 'adapters'), 'the hits are recorded only with no file the base lacks').toBe('');
  const w = await makeWorld();
  const hits = handlesIn((await oneSessionIndexedInTwoSteps(w)).hits);
  for (const key of [...SEARCHES.map(searchKey), ...FINDS.map(findKey)]) expect(hits[key], `the merge base answers "${key}"`).toBeDefined();
  mkdirSync(dirname(GOLDEN), { recursive: true });
  writeFileSync(GOLDEN, `${JSON.stringify({ base: BASE, command: 'DH3476_GOLDEN=write vitest run tests/acceptance/3476/golden.test.ts, in a checkout of the base with its own build', hits }, null, 2)}\n`);
}, 3_600_000);
