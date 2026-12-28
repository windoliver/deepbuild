import { expect, test } from 'vitest';
import { decide, type Fact, type SessionFacts } from '../../../packages/hub/src/status.ts';

const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);
const SEEN = NOW - 60_000;
const STATUSES = ['working', 'waiting', 'finished', 'failed', 'stuck'] as const;
const CLAIMS = ['none', 'FAIL', 'BLOCKED', 'INVALID', 'INCONCLUSIVE', 'stale', 'unjudged', 'PASS'] as const;
const BOTH = [false, true] as const;

interface Combination {
  ask: boolean;
  gone: boolean;
  words: boolean;
  hooks: boolean;
  promised: boolean;
  status: (typeof STATUSES)[number];
  claim: (typeof CLAIMS)[number];
}

function combinations(): Combination[] {
  const all: Combination[] = [];
  for (const ask of BOTH)
    for (const gone of BOTH)
      for (const words of BOTH)
        for (const hooks of BOTH)
          for (const promised of BOTH)
            for (const status of STATUSES)
              for (const claim of CLAIMS) all.push({ ask, gone, words, hooks, promised, status, claim });
  return all;
}

const CLAIM_WORD: Record<Exclude<Combination['claim'], 'none' | 'PASS'>, string> = {
  FAIL: 'sent back',
  BLOCKED: 'BLOCKED',
  INVALID: 'INVALID',
  INCONCLUSIVE: 'INCONCLUSIVE',
  stale: 'stale',
  unjudged: 'says done',
};

function designState(c: Combination): string {
  const midTurn = c.status === 'working' || c.status === 'waiting';
  if (c.ask) return 'needs you';
  if (c.gone && midTurn) return 'flagged';
  if (c.status === 'waiting' || c.words) return 'needs you';
  if (c.hooks || c.status === 'stuck') return 'stuck';
  if (c.promised || c.status === 'failed') return 'flagged';
  if (c.claim !== 'none' && c.claim !== 'PASS') return CLAIM_WORD[c.claim];
  if (c.status === 'working') return 'working';
  if (c.claim === 'PASS') return 'PASS';
  if (c.status === 'finished') return 'finished';
  return 'quiet';
}

function factsOf(c: Combination, n: number): SessionFacts {
  let pos = 0;
  const fact = (kind: string): Fact => ({ kind, ts: SEEN, log_pos: (pos += 1) });
  const made = fact('claim.made');
  const judged = fact('verdict.recorded');
  const outcome = c.claim === 'unjudged' || c.claim === 'none' ? null : c.claim === 'stale' ? 'PASS' : c.claim;
  return {
    id: `s${n}`,
    project_id: null,
    agent: 'claude',
    worktree: null,
    status: c.status,
    statusBy: fact('hook.received'),
    stopCause: null,
    last_seen: SEEN,
    seenBy: fact('hook.received'),
    ...(c.ask ? { asks: { n: 1, since: SEEN, facts: [fact('ask.created')] } } : {}),
    ...(c.gone ? { gone: fact('session.gone') } : {}),
    ...(c.words ? { words: { outcome: 'stalled', at: fact('answer.delivery') } } : {}),
    ...(c.hooks ? { cantRun: fact('reading.recorded') } : {}),
    ...(c.promised ? { promised: { due: SEEN, quote: 'I will check the build', at: fact('promise.made') } } : {}),
    ...(c.claim === 'none' ? {} : { claim: { made, outcome, ...(outcome === null ? {} : { judged }), ...(c.claim === 'stale' ? { stale: fact('verdict.stale') } : {}), round: 1, owner: null, evidence: null } }),
  };
}

const said = (c: Combination): string =>
  [c.ask ? 'an open ask' : '', c.gone ? 'process gone' : '', `status ${c.status}`, c.words ? 'words stalled or timed out' : '', c.hooks ? "hooks can't run" : '', c.promised ? 'promised check due' : '', c.claim === 'none' ? '' : `claim ${c.claim}`].filter(Boolean).join(', ');

test("#3925.e64e724f packages/hub/src/status.ts (TABLE) and the design's precedence list agree on all 1,280 fact combinations (0 mismatches)", () => {
  const all = combinations();
  expect(all.length, 'the fact combinations checked').toBe(1280);
  const differ: string[] = [];
  const kinds = new Map<string, number>();
  all.forEach((c, n) => {
    const design = designState(c);
    const reads = decide(factsOf(c, n), NOW).state;
    if (reads === design) return;
    const kind = `read "${reads}" where the design says "${design}"`;
    kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
    differ.push(`decide reads "${reads}" where the design says "${design}": ${said(c)}`);
  });
  const report = [
    `${all.length} combinations checked: ${all.length - differ.length} agree with the design's order, ${differ.length} differ`,
    ...[...kinds].map(([kind, count]) => `- ${count} ${kind}`),
    ...differ,
  ].join('\n');
  expect(differ.length, report).toBe(0);
});
