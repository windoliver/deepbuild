import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openRecord, ulid, type EventInput } from '@deepbuild/record';
import type { Verdict } from '@deepbuild/verdicts';
import { expect, it } from 'vitest';
import { StopJudging, type StopJudgingOptions } from '../src/stop-judging.js';

const COMMIT = 'a'.repeat(40);
const FLOOR_REASON = "the definition's hash differs from the one locked for task:item42; changed: .deepbuild/checks/total.sh";

interface World { dir: string; claim: string; judging: () => StopJudging; settling: { run: () => Promise<void> }; readingTold: Promise<void>; appends: { after: Promise<void> }; outcomes: () => Promise<string[]>; reasons: () => Promise<string[]> }

async function recorded(body: (w: World) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'floor-holds-'));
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
    const settling = { run: async () => undefined };
    const appends = { after: Promise.resolve() };
    let told: () => void = () => undefined;
    const readingTold = new Promise<void>((resolve) => { told = resolve; });
    const judging = () => new StopJudging({
      settings: { held: [] },
      state: () => ({ live: new Map([['S1', { turn: 1, agent: 'claude-code' }]]), sessions: new Map(), sessionHosts: new Map() }),
      services: {
        record, now,
        gate: { writing: () => undefined, written: () => undefined, verdictOf: () => failed, holds: () => false, standing: () => [] },
        openItems: { settled: () => settling.run(), stillNeeded: async () => undefined, letGo: () => undefined },
        canvasSide: { letGo: () => undefined, revisionsOf: () => undefined },
        checkKinds: async () => { throw Error('no checkout'); },
      },
      events: { append: async (c: typeof core, e: EventInput) => { await appends.after; await record.append(c, e); }, connection: () => core, appendReading: async () => told() },
    } as unknown as StopJudgingOptions);
    const verdicts = async () => (await record.read({ after: 0, kinds: ['verdict.made'] })).map((e) => e.data as { outcome: string; reasons: string[] });
    await body({ dir, claim, judging, settling, readingTold, appends, outcomes: async () => (await verdicts()).map((v) => v.outcome), reasons: async () => (await verdicts()).flatMap((v) => v.reasons) });
  } finally {
    await record.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

it('a claim INVALID at the floor stays INVALID when its snapshot then runs over budget', () => recorded(async (w) => {
  const judging = w.judging();
  await judging.invalid(w.claim, COMMIT, FLOOR_REASON);
  await judging.invalid(w.claim, COMMIT, 'its snapshot ran past the budget: 9000 untracked files', 'INCONCLUSIVE');
  expect(await w.outcomes()).toEqual(['INVALID']);
  expect((await w.reasons()).join()).toContain('.deepbuild/checks/total.sh');
}));

it('an early claim INVALID at the lock gets no later verdict once its session lets it go and its checks end', () => recorded(async (w) => {
  const judging = w.judging();
  judging.kept.set(w.claim, { session: 'S1', turn: undefined, laned: true });
  await judging.invalid(w.claim, COMMIT, FLOOR_REASON);
  judging.letGo('S1');
  judging.kept.set(w.claim, { session: 'S1', turn: 1, laned: false });
  await judging.judged(w.claim);
  expect(await w.outcomes()).toEqual(['INVALID']);
}));

it('a claim INVALID at the floor gets no later verdict when judged again after a restart', () => recorded(async (w) => {
  await w.judging().invalid(w.claim, COMMIT, FLOOR_REASON);
  const restarted = w.judging();
  restarted.kept.set(w.claim, { session: 'S1', turn: 1, laned: false });
  await restarted.judged(w.claim);
  expect(await w.outcomes()).toEqual(['INVALID']);
}));

it('a floor INVALID recorded while a verdict is being written is the last verdict of its claim', () => recorded(async (w) => {
  const judging = w.judging();
  w.settling.run = () => judging.invalid(w.claim, COMMIT, FLOOR_REASON);
  judging.kept.set(w.claim, { session: 'S1', turn: 1, laned: false });
  await judging.judged(w.claim);
  expect(await w.outcomes()).toEqual(['INVALID']);
}));

it('a claim INVALID at the floor whose checks fail to start records no BLOCKED verdict', () => recorded(async (w) => {
  const judging = w.judging();
  await judging.invalid(w.claim, COMMIT, FLOOR_REASON);
  await judging.runClaim({ claim: w.claim, session: 'S1', task: 'task:item42', commit: COMMIT, base: 'b'.repeat(40), cwd: w.dir, deliverables: [], requirements: [], checks: [], definition: 'none', joins: true });
  await w.readingTold;
  expect(await w.outcomes()).toEqual(['INVALID']);
}));

it('a verdict written while the floor INVALID is still being appended is not recorded after it', () => recorded(async (w) => {
  const judging = w.judging();
  let release: () => void = () => undefined;
  w.appends.after = new Promise<void>((resolve) => { release = resolve; });
  judging.kept.set(w.claim, { session: 'S1', turn: 1, laned: false });
  const floor = judging.invalid(w.claim, COMMIT, FLOOR_REASON);
  const judged = judging.judged(w.claim);
  await new Promise<void>((resolve) => setImmediate(resolve));
  release();
  await Promise.all([floor, judged]);
  expect(await w.outcomes()).toEqual(['INVALID']);
}));
