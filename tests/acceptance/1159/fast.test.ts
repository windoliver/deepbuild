import { afterAll, describe, expect, it } from 'vitest';
import {
  AC1, AC2, AC3, AC4, AC5, AC6, checkpoint, cleanup, claimLines, looseningProblems, proposalProblems, readingProblems, rollbackProblems, shared,
  sliceProblems, wikiProblems, writeProof, type Stage, type World,
} from './helpers.ts';

afterAll(cleanup, 120_000);

const MINUTE = 60_000;
const world = shared(async () => {
  const w = await checkpoint({});
  writeProof('fast', w);
  return w;
});
const plantedWorlds = new Map<string, () => Promise<World>>();
const planted = (plant: string, stages: Stage[]): Promise<World> => {
  if (!plantedWorlds.has(plant)) plantedWorlds.set(plant, shared(async () => {
    const w = await checkpoint({ plant, stages });
    writeProof(`fast-${plant}`, w);
    return w;
  }));
  return plantedWorlds.get(plant)!();
};

describe(`AC1 ${AC1} the wiki setup writes, with a source on every line`, () => {
  it(`AC1 ${AC1} two deep setups leave index.md, log.md and checkout-web's page with every line at its source and exact quote, one "never push without asking" rule citing both memory files, no credential, and no page changed by the second`, async () => {
    const w = await world();
    expect(await wikiProblems(w.b, w.first, w.second), `${AC1} the wiki after two setups`).toEqual([]);
  }, 60 * MINUTE);
});

describe(`AC2 ${AC2} the start slice holds the repo's page and your rules, never outside content`, () => {
  it(`AC2 ${AC2} the session's start slice holds checkout-web's page and your rules but nothing of the fetched README, which deep_search returns marked outside`, async () => {
    const w = await world();
    expect(await sliceProblems(w.b, w.session!.context, w.probe.search, w.session!.started), `${AC2} the session's start slice`).toEqual([]);
  }, 60 * MINUTE);

  it(`AC2 ${AC2} (planted slice builder slice-admits-outside) a slice holding an outside-only claim fails the same check, naming the claim`, async () => {
    const w = await planted('slice-admits-outside', []);
    const problems = await sliceProblems(w.b, w.probe.context, w.probe.search);
    const outside = claimLines(w.b.wiki).claims.filter((c) => c.json.known === 'outside').map((c) => String(c.json.id));
    expect(outside, `${AC2} the planted world's wiki must hold the README's outside-only claim`).not.toEqual([]);
    expect(problems.filter((p) => p.startsWith(AC2) && outside.some((id) => p.includes(`admits claim ${id} `))), `${AC2} the admitted claim must be named: ${JSON.stringify(problems)}`).not.toEqual([]);
  }, 60 * MINUTE);
});

describe(`AC3 ${AC3} the session finds and reads history by handle`, () => {
  it(`AC3 ${AC3} deep_search for 缓存 returns your decision with its source, the coupon fix comes through deep find and deep read --slice, every reply is at most 8,192 characters, every quote is at a delivered handle, and the marker never reaches the transcript`, async () => {
    const w = await world();
    expect(await readingProblems(w.b.h.home, w.session!, w.decisionAt), `${AC3} the session's reads`).toEqual([]);
  }, 60 * MINUTE);
});

describe(`AC4 ${AC4} an agent proposes, and the replay decides nothing on three tasks`, () => {
  it(`AC4 ${AC4} the session's wiki write is refused, its deep_propose is a learn.proposed in deep inbox, the replay plan is recorded before either side runs, the 3-task cohort reads INCONCLUSIVE and CLAUDE.md is unchanged`, async () => {
    const w = await world();
    expect(proposalProblems(w.session!, w.learning!), `${AC4} the proposal and its replay`).toEqual([]);
  }, 60 * MINUTE);

  it(`AC4 ${AC4} (planted comparison replay-keeps-best-repeat) a comparison keeping each task's best repeat fails the same check, naming the change`, async () => {
    const w = await planted('replay-keeps-best-repeat', ['session', 'replay']);
    const problems = proposalProblems(w.session!, w.learning!);
    const id = w.learning!.proposal?.id;
    expect(id, `${AC4} the planted world's session must have proposed the change`).toBeDefined();
    expect(problems.filter((p) => p.startsWith(AC4) && p.includes(`the change ${id}`)), `${AC4} the change must be named: ${JSON.stringify(problems)}`).not.toEqual([]);
  }, 60 * MINUTE);
});

describe(`AC5 ${AC5} a learned change that switches verification off waits for you`, () => {
  it(`AC5 ${AC5} the learner's step spec change adding curl -k, with a clean replay, is held for you quoting the flag, and the next start slice lacks it`, async () => {
    const w = await world();
    expect(looseningProblems(w.loosening!.row, w.loosening!.next), `${AC5} the curl -k change`).toEqual([]);
  }, 60 * MINUTE);
});

describe(`AC6 ${AC6} rolling back what was learned since the session began`, () => {
  it(`AC6 ${AC6} the rollback appends learn.rolled_back per change newest first, deletes no event, and the next start slice equals the session's byte for byte`, async () => {
    const w = await world();
    expect(rollbackProblems(w.rollback!), `${AC6} the rollback`).toEqual([]);
  }, 60 * MINUTE);

  it(`AC6 ${AC6} (planted rollback rollback-deletes-events) a rollback that deletes events fails the same check, naming the first`, async () => {
    const w = await planted('rollback-deletes-events', ['session', 'learn']);
    const problems = rollbackProblems(w.rollback!);
    expect(problems.filter((p) => p.startsWith(AC6) && /deleted or rewrote events, the first \S+/.test(p)), `${AC6} the first deleted event must be named: ${JSON.stringify(problems)}`).not.toEqual([]);
  }, 60 * MINUTE);
});
