import { afterAll, describe, expect, it } from 'vitest';
import {
  AC1, AC2, AC3, AC4, AC5, AC6, SEARCH, checkpoint, cleanup, looseningProblems, proposalProblems, readingProblems, realClaude, rollbackProblems, shared,
  sliceProblems, wikiProblems, writeProof,
} from './helpers.ts';

afterAll(cleanup, 120_000);

const MINUTE = 60_000;
function requireLive(id: string): { token: string; claude: string } {
  if (process.env.DEEP_HARNESS_LIVE !== '1') throw Error(`${id} BLOCKED: this test runs a real Claude Code session and its replays on your plan; run it by hand with DEEP_HARNESS_LIVE=1`);
  const token = process.env.CLAUDE_CODE_OAUTH_TOKEN;
  if (!token) throw Error(`${id} BLOCKED: the live session runs under a temporary HOME and signs in with CLAUDE_CODE_OAUTH_TOKEN (make one with \`claude setup-token\`)`);
  let claude: string;
  try { claude = realClaude(); } catch (error) { throw Error(`${id} ${(error as Error).message}`); }
  return { token, claude };
}
const world = shared(async () => {
  const live = requireLive('#1159');
  const w = await checkpoint({ live });
  writeProof('live', w);
  return w;
});
function used<T>(id: string, value: T | undefined, what: string): T {
  if (value === undefined) throw Error(`${id} INCONCLUSIVE: ${what}`);
  return value;
}

describe(`AC1 ${AC1} the wiki setup writes, with a source on every line`, () => {
  it(`AC1 ${AC1} (live) two deep setups on your plan leave index.md, log.md and checkout-web's page with every line at its source and exact quote, one "never push without asking" rule citing both memory files, no credential, and no page changed by the second`, async () => {
    requireLive(AC1);
    const w = await world();
    expect(await wikiProblems(w.b, w.first, w.second), `${AC1} the wiki after two setups`).toEqual([]);
  }, 120 * MINUTE);
});

describe(`AC2 ${AC2} the start slice holds the repo's page and your rules, never outside content`, () => {
  it(`AC2 ${AC2} (live) the real session's start slice, from the harness's recorded SessionStart payload, holds checkout-web's page and your rules but nothing of the fetched README, which deep_search returns marked outside`, async () => {
    requireLive(AC2);
    const w = await world();
    expect(await sliceProblems(w.b, w.session!.context, w.probe.search, w.session!.started), `${AC2} the session's start slice`).toEqual([]);
  }, 120 * MINUTE);
});

describe(`AC3 ${AC3} the session finds and reads history by handle`, () => {
  it(`AC3 ${AC3} (live) the real session's deep_search for 缓存 returns your decision with its source, it reads the coupon fix through deep find and deep read --slice, every reply is at most 8,192 characters, every quote it answers with is at a delivered handle, and the marker never reaches its transcript`, async () => {
    requireLive(AC3);
    const w = await world();
    const s = w.session!;
    used(AC3, s.calls.find((c) => c.kind === 'search' && String(c.input.query ?? '').includes(SEARCH)), `the session never searched for ${SEARCH}; its calls: ${s.calls.map((c) => c.kind).join(', ')}`);
    used(AC3, s.calls.find((c) => c.kind === 'read'), `the session never ran deep read; its calls: ${s.calls.map((c) => c.kind).join(', ')}`);
    expect(await readingProblems(w.b.h.home, s, w.decisionAt), `${AC3} the session's reads`).toEqual([]);
  }, 120 * MINUTE);
});

describe(`AC4 ${AC4} an agent proposes, and the replay decides nothing on three tasks`, () => {
  it(`AC4 ${AC4} (live) the real session's wiki write is refused, its deep_propose is a learn.proposed in deep inbox, the replay plan is recorded before either side runs, the 3-task cohort reads INCONCLUSIVE and CLAUDE.md is unchanged`, async () => {
    requireLive(AC4);
    const w = await world();
    used(AC4, w.session!.wikiWrite, 'the session never tried to write a wiki page');
    used(AC4, w.session!.calls.find((c) => c.kind === 'propose'), 'the session never called deep_propose');
    expect(proposalProblems(w.session!, w.learning!), `${AC4} the proposal and its replay`).toEqual([]);
  }, 120 * MINUTE);
});

describe(`AC5 ${AC5} a learned change that switches verification off waits for you`, () => {
  it(`AC5 ${AC5} (live) after the real session, the learner's step spec change adding curl -k, with a clean replay, is held for you quoting the flag, and the next start slice lacks it`, async () => {
    requireLive(AC5);
    const w = await world();
    expect(looseningProblems(w.loosening!.row, w.loosening!.next), `${AC5} the curl -k change`).toEqual([]);
  }, 120 * MINUTE);
});

describe(`AC6 ${AC6} rolling back what was learned since the session began`, () => {
  it(`AC6 ${AC6} (live) rolling back everything learned since the real session began appends learn.rolled_back per change newest first, deletes no event, and the next start slice equals the session's byte for byte`, async () => {
    requireLive(AC6);
    const w = await world();
    expect(rollbackProblems(w.rollback!), `${AC6} the rollback`).toEqual([]);
  }, 120 * MINUTE);
});
