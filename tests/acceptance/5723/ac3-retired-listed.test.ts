import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { knownFiles, mergeKnown } from '../../../scripts/known-lists.mjs';

const ID = '#5723.66446f49';
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const TRAPPED = [
  "tests/acceptance/3975/ac1-budget.test.ts › AC1 #3975.8bce6a80 on the 8,000-agent fixture with 8 blocks, worker_buffers on 4 threads within half one_instance's wall time, syncing under 0.2 ms a step › AC1 #3975.8bce6a80 worker_buffers on 4 threads takes at most 0.5x one_instance's step wall time at p50 and p95, with dirty-page sync under 0.2 ms a step at p95; judged on a reference Mac at rest, a reading under load",
  "tests/acceptance/3975/ac2-same-bits.test.ts › AC2 #3975.ee809b76 worker_buffers gives one_instance's bits over 600 steps on any threads, in any block order, and in headless Chrome › AC2 #3975.ee809b76 worker_buffers on 1, 2 and 4 threads, and on 4 with blocks run descending and in a seeded shuffled order, gives one_instance's step hashes and deep hashes at every step",
  "tests/acceptance/3975/ac2-same-bits.test.ts › AC2 #3975.ee809b76 worker_buffers gives one_instance's bits over 600 steps on any threads, in any block order, and in headless Chrome › AC2 #3975.ee809b76 the web player in headless Chrome gives one_instance's step hashes and deep hashes at every step",
  "tests/acceptance/3975/ac4-planted-sync.test.ts › AC4 #3975.1b9e42e3 a sync that skips a page step(k) dirtied fails criterion 2's comparison on step 1's hash › AC4 #3975.1b9e42e3 a planted worker_buffers sync that leaves out the highest page step(k) dirtied (sync_skips_dirty_page) fails the comparison with one_instance, naming step 1's hash",
  "tests/acceptance/3975-oracle/thread-count-determinism.test.ts › AC2 #3975.ee809b76 upstream's parallel determinism contract on our worker_buffers form › AC2 #3975.ee809b76 identical_results_for_any_worker_count: worker_buffers on 2, 4 and 8 threads gives the 1-thread run's step hash and block fuel at each of 160 steps and its deep hash every 10",
  "tests/acceptance/3975-oracle/thread-count-determinism.test.ts › AC2 #3975.ee809b76 upstream's parallel determinism contract on our worker_buffers form › AC2 #3975.ee809b76 identical_results_for_any_worker_count fails a planted sync that skips a dirtied page (sync_skips_dirty_page) on 2 threads, naming step 1",
  "tests/acceptance/3975-oracle/thread-count-determinism.test.ts › AC2 #3975.ee809b76 upstream's parallel determinism contract on our worker_buffers form › AC2 #3975.ee809b76 parallel_and_sequential_builds_agree: after 620 steps, worker_buffers on 4 threads, one_instance and the single-threaded web player hold one last deep hash",
  "tests/acceptance/3975-redraft-premises/ac4-planted-sync.test.ts › AC4 #3975.1b9e42e3 a sync that skips a page step(k) dirtied fails criterion 2's comparison on step 1's hash › AC4 #3975.1b9e42e3 a planted worker_buffers sync that leaves out the highest page step(k) dirtied (sync_skips_dirty_page) fails the comparison with one_instance, naming step 1's hash",
  "tests/acceptance/3975-redraft-4688/budgets.test.ts › #3975.8bce6a80 worker_buffers on 4 threads against one_instance on #212's 8,000-agent fixture with 8 blocks, judged on each run's idle cores › #3975.8bce6a80 worker_buffers on 4 threads runs at most 0.5x one_instance wall time with dirty-page sync under 0.2 ms/step on the 8,000-agent fixture with 8 blocks on a reference Mac",
];

type Skip = { id?: unknown; redraft?: unknown; retired?: unknown };

const skipsInKnownFailuresFolder = (): Skip[] => {
  const parts = knownFiles(REPO).slice(1).map((path: string) => readFileSync(join(REPO, path), 'utf8'));
  const { skips = [] } = mergeKnown(parts) as { skips?: Skip[] };
  return skips;
};

const skipOf = (skips: Skip[], id: string): Skip | undefined => skips.find((skip) => skip.id === id);

const redraftProblems = (id: string, redraft: unknown): string[] => {
  const own = id.split(' › ')[0];
  if (typeof redraft !== 'string') return [`${id}: names no redraft`];
  if (!/^tests\/acceptance\/[^/]+\/.+\.test\.ts$/.test(redraft)) return [`${id}: its redraft ${redraft} is not an acceptance test file`];
  if (redraft === own) return [`${id}: its redraft is its own file ${own}`];
  if (!existsSync(join(REPO, redraft)) || !statSync(join(REPO, redraft)).isFile()) return [`${id}: its redraft ${redraft} is not in the tree`];
  return [];
};

describe(`${ID} every #3975 test that bakes #212's 8,000-agent steer fixture with its budgets from before ADR 0094-0096 is retired in known-failures/ with its redraft`, () => {
  it(`${ID} each such test is listed in known-failures/ as a retired skip under its vitest id`, () => {
    const skips = skipsInKnownFailuresFolder();
    const missing = TRAPPED.filter((id) => skipOf(skips, id)?.retired !== true);
    expect(missing, 'the trapped #3975 tests with no retired skip in known-failures/').toEqual([]);
  });

  it(`${ID} each such entry names a redraft, another acceptance test file the tree holds`, () => {
    const skips = skipsInKnownFailuresFolder();
    const problems = TRAPPED.flatMap((id) => {
      const skip = skipOf(skips, id);
      return skip ? redraftProblems(id, skip.redraft) : [`${id}: not listed in known-failures/`];
    });
    expect(problems, 'the trapped #3975 tests whose known-failures/ entry names no redraft in the tree').toEqual([]);
  });
});
