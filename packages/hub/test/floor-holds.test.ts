import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { openRecord, ulid, type EventInput } from '@deepbuild/record';
import type { Verdict } from '@deepbuild/verdicts';
import { expect, it } from 'vitest';
import { StopJudging, type StopJudgingOptions } from '../src/stop-judging.js';

const COMMIT = 'a'.repeat(40);
const HASH_CHANGED = "the definition's hash differs from the one locked for task:item42; changed: .deepbuild/checks/total.sh";

async function recorded(body: (w: { claim: string; judging: () => StopJudging; outcomes: () => Promise<string[]>; reasons: () => Promise<string[]> }) => Promise<void>) {
  const dir = mkdtempSync('/tmp/floor-holds-');
  const now = () => Date.UTC(2026, 11, 27);
  const record = await openRecord({ path: join(dir, 'record.db'), now });
  try {
    const core = { writer: 'core', actor: 'you', scope: 'you', session: 'S1', agent: 'claude-code' };
    const id = ulid(now());
    await record.append(core, { v: 2, id, kind: 'claim.made', ts: now(), data: { task_ref: 'task:item42', attempt: 1, commit: COMMIT, scope: 'session', predictions: [] } });
    const claim = `claim:${id}`;
    const failed: Verdict = {
      claim, commit: COMMIT, outcome: 'FAIL', stale: false, reasons: ['total.sh: exit 1'], checks: [], requirements: [], smallest: null, points_to: null, open_items: [], send_backs: [], fix_tasks: [], asks: [], contradictions: [],
      key: { commit: COMMIT, doc_revisions: [], check_digests: [], state_digests: [], environment: 'test', tools: [] },
    };
    const judging = () => new StopJudging({
      settings: {},
      state: () => ({ live: new Map([['S1', { turn: 1 }]]), sessions: new Map() }),
      services: {
        record, now,
        gate: { writing: () => undefined, written: () => undefined, verdictOf: () => failed, holds: () => false, standing: () => [] },
        openItems: { settled: async () => undefined, letGo: () => undefined },
        canvasSide: { letGo: () => undefined, revisionsOf: () => undefined },
      },
      events: { append: async (c: typeof core, e: EventInput) => { await record.append(c, e); }, connection: () => core },
    } as unknown as StopJudgingOptions);
    const verdicts = async () => (await record.read({ after: 0, kinds: ['verdict.made'] })).map((e) => e.data as { outcome: string; reasons: string[] });
    await body({ claim, judging, outcomes: async () => (await verdicts()).map((v) => v.outcome), reasons: async () => (await verdicts()).flatMap((v) => v.reasons) });
  } finally {
    await record.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

it('a claim INVALID at the floor stays INVALID when its snapshot then runs over budget', () => recorded(async (w) => {
  const judging = w.judging();
  await judging.invalid(w.claim, COMMIT, HASH_CHANGED);
  await judging.invalid(w.claim, COMMIT, 'its snapshot ran past the budget: 9000 untracked files', 'INCONCLUSIVE');
  expect(await w.outcomes()).toEqual(['INVALID']);
  expect((await w.reasons()).join()).toContain('.deepbuild/checks/total.sh');
}));

it('an early claim INVALID at the lock gets no later verdict once its session lets it go and its checks end', () => recorded(async (w) => {
  const judging = w.judging();
  judging.kept.set(w.claim, { session: 'S1', turn: undefined, laned: true });
  await judging.invalid(w.claim, COMMIT, HASH_CHANGED);
  judging.letGo('S1');
  judging.kept.set(w.claim, { session: 'S1', turn: 1, laned: false });
  await judging.judged(w.claim);
  expect(await w.outcomes()).toEqual(['INVALID']);
}));

it('a claim INVALID at the floor gets no later verdict when judged again after a restart', () => recorded(async (w) => {
  await w.judging().invalid(w.claim, COMMIT, HASH_CHANGED);
  const restarted = w.judging();
  restarted.kept.set(w.claim, { session: 'S1', turn: 1, laned: false });
  await restarted.judged(w.claim);
  expect(await w.outcomes()).toEqual(['INVALID']);
}));
