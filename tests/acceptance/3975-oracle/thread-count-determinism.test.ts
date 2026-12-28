/*
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) the upstream project's authors
 * Ported from rapier crates/rapier3d/tests/thread_count_determinism.rs and crates/rapier3d/tests/parallel_path_parity.rs
 * at commit 3406750a38286a0d3c7d0f4be2f9d53153e81d90
 */
import { describe, it } from 'vitest';
import { bakedInTheWebPlayer, brief, expectNoProblems, expectProblemsNaming, logicDebug, prebuild, type Baked } from '../212/helpers.ts';
import { ITEM, crowd, crowdBakes, ranAsAskedProblems } from '../3975/fixture.ts';
import { titlePrefix } from '../3975/helpers.ts';

prebuild(logicDebug);
const ID = titlePrefix(2);
const UPSTREAM_STEPS = 160;
const UPSTREAM_SAMPLE_EVERY = 10;
const PARITY_STEPS = 220 + 10 * 40;
const PARITY_CHECKPOINT_EVERY = 20;
const PLANTED_STEPS = 3;
const THREAD_COUNTS = [2, 4, 8];
const RUN_LIMIT_MS = 25 * 60_000;
const TEST_LIMIT_MS = 30 * 60_000;

function divergenceAtEveryStep(base: Baked, run: Baked, steps: number, threads: string): string[] {
  const out = run.traps.map((trap) => `${run.what}: ${trap.item} trapped ${trap.kind} at step ${trap.step}`);
  for (let step = 0; step < steps && !out.length; step++) {
    const [want, got] = [base.rows.get(step)?.[ITEM], run.rows.get(step)?.[ITEM]];
    if (!want || want.hash === null) out.push(`${base.what}, step ${step}: no step hash to compare`);
    else if (got?.hash !== want.hash) out.push(`state divergence at step ${step}, ${threads} vs 1: step hash ${got?.hash ?? 'none'} against ${want.hash}`);
    else if (JSON.stringify(got.blocks) !== JSON.stringify(want.blocks) || got.fuel !== want.fuel) out.push(`fuel divergence at step ${step}, ${threads} vs 1: blocks ${brief(got.blocks)} and fuel ${got.fuel} against ${brief(want.blocks)} and ${want.fuel}`);
  }
  const [wanted, held] = [base.checkpoints[ITEM] ?? new Map<number, string>(), run.checkpoints[ITEM] ?? new Map<number, string>()];
  if (wanted.size < steps / UPSTREAM_SAMPLE_EVERY) out.push(`${base.what}: ${wanted.size} deep hashes, fewer than one every ${UPSTREAM_SAMPLE_EVERY} steps`);
  for (const step of [...new Set([...wanted.keys(), ...held.keys()])].sort((a, b) => a - b)) {
    if (wanted.get(step) !== held.get(step)) { out.push(`deep hash divergence at step ${step}, ${threads} vs 1: ${held.get(step) ?? 'none'} against ${wanted.get(step) ?? 'none'}: the two pool sizes stored the same step in a different layout`); break; }
  }
  return out;
}
function lastDeepHash(baked: Baked): [number, string] | null {
  const held = [...(baked.checkpoints[ITEM] ?? new Map<number, string>()).entries()].sort((a, b) => a[0] - b[0]);
  return held.at(-1) ?? null;
}
function lastDeepHashProblems(reference: Baked, other: Baked): string[] {
  const [want, got] = [lastDeepHash(reference), lastDeepHash(other)];
  if (want === null || want[0] < PARITY_STEPS - PARITY_CHECKPOINT_EVERY) return [`${reference.what}: its last deep hash is ${brief(want)}, not one within the last ${PARITY_CHECKPOINT_EVERY} of ${PARITY_STEPS} steps`];
  return JSON.stringify(got) === JSON.stringify(want) ? [] : [`${other.what}: the last deep hash drifted: got ${brief(got)}, expected ${brief(want)}, ${reference.what}'s. This build's work distribution changed what it computes`];
}

describe(`${ID} upstream's parallel determinism contract on our worker_buffers form`, () => {
  it(`${ID} identical_results_for_any_worker_count: worker_buffers on 2, 4 and 8 threads gives the 1-thread run's step hash and block fuel at each of 160 steps and its deep hash every 10`, () => {
    const [base, ...runs] = crowdBakes({ verdict: 'worker_buffers' }, [1, ...THREAD_COUNTS].map((threads) => ({ threads })), UPSTREAM_STEPS, UPSTREAM_SAMPLE_EVERY, RUN_LIMIT_MS);
    expectNoProblems([base!, ...runs].flatMap((run, i) => ranAsAskedProblems(run, 'worker_buffers', { threads: [1, ...THREAD_COUNTS][i]! }, UPSTREAM_STEPS)), 'each bake ran the document\'s 8 blocks as asked');
    expectNoProblems(runs.flatMap((run, i) => divergenceAtEveryStep(base!, run, UPSTREAM_STEPS, `${THREAD_COUNTS[i]} threads`)), 'worker_buffers on more threads against 1');
  }, TEST_LIMIT_MS);

  it(`${ID} identical_results_for_any_worker_count fails a planted sync that skips a dirtied page (sync_skips_dirty_page) on 2 threads, naming step 1`, () => {
    const [base] = crowdBakes({ verdict: 'worker_buffers' }, [{ threads: 1 }], PLANTED_STEPS, 1, RUN_LIMIT_MS);
    const [two] = crowdBakes({ verdict: 'worker_buffers', planted: 'sync_skips_dirty_page' }, [{ threads: 2 }], PLANTED_STEPS, 1, RUN_LIMIT_MS);
    expectProblemsNaming(divergenceAtEveryStep(base!, two!, PLANTED_STEPS, '2 threads'), ['divergence at step 1, 2 threads vs 1'], 'sync_skips_dirty_page');
  }, TEST_LIMIT_MS);

  it(`${ID} parallel_and_sequential_builds_agree: after 620 steps, worker_buffers on 4 threads, one_instance and the single-threaded web player hold one last deep hash`, async () => {
    const [sequential] = crowdBakes({ verdict: 'one_instance' }, [{ threads: 1 }], PARITY_STEPS, PARITY_CHECKPOINT_EVERY, RUN_LIMIT_MS);
    const [parallel] = crowdBakes({ verdict: 'worker_buffers' }, [{ threads: 4 }], PARITY_STEPS, PARITY_CHECKPOINT_EVERY, RUN_LIMIT_MS);
    const [web] = await bakedInTheWebPlayer([{ piece: crowd(PARITY_CHECKPOINT_EVERY), steps: PARITY_STEPS, what: 'the fixture' }], RUN_LIMIT_MS);
    expectNoProblems([...lastDeepHashProblems(sequential!, parallel!), ...lastDeepHashProblems(sequential!, web!)], 'the parallel build and the sequential ones');
  }, TEST_LIMIT_MS);
});
