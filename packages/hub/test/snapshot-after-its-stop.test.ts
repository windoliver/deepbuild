import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ALL_DRAFTS, BEHAVIOR, CHECK_FILE, QUESTION, askNamed, cleanup, control, draftFor, lockedFor, makeWorld, req, Session, settle,
  startHub, stopHub, stopsOf, taskOf, type Ev, type Hub, type Line,
} from '../../../tests/acceptance/303/helpers.ts';

afterEach(cleanup);

const FIX = 'src/auth.js';
const FIX_SOURCE = "exports.rejectsExpired = (token) => token.exp <= Date.now() / 1000;\n";
const WENT_ON = 'not checked: the agent went on before this work was saved';

const drafts = () => [
  draftFor(BEHAVIOR, { requirements: [req('R1', `${BEHAVIOR}: an expired token is rejected with 401`, { check: CHECK_FILE, asserts: [`${CHECK_FILE}:3`] })] }),
  ...ALL_DRAFTS().filter((d) => d.ask !== BEHAVIOR),
];

const claimsOf = (events: readonly Ev[], ref: string) => events.filter((e) => e.kind === 'claim.made' && e.data.task_ref === ref);
const runsOf = (events: readonly Ev[], claim: Ev) => events.filter((e) => e.kind === 'run.started' && e.data.claim === `claim:${claim.id}`);
const endedOf = (events: readonly Ev[], run: Ev) => events.find((e) => e.kind === 'run.finished' && e.data.run === run.data.run);
const verdictsOf = (events: readonly Ev[], claim: Ev) => events.filter((e) => e.kind === 'verdict.made' && e.data.claim === `claim:${claim.id}`);
const heldOf = (events: readonly Ev[], claim: Ev) => events.filter((e) => e.kind === 'check.held' && e.data.claim === `claim:${claim.id}`);
const judged = (events: readonly Ev[], claim: Ev) => runsOf(events, claim).length > 0 && runsOf(events, claim).every((r) => endedOf(events, r)) && verdictsOf(events, claim).length > 0;
const rowOf = async (hub: Hub, s: Session): Promise<Line | undefined> => ((await control(hub, 'status.read', {})).rows as Line[]).find((r) => String(r.id).includes(s.id));

async function fixedTurn(hub: Hub, s: Session): Promise<string> {
  await s.start();
  await s.typed(BEHAVIOR);
  const locked = await settle(hub, (all) => { const ref = taskOf(askNamed(all, s, BEHAVIOR)); return ref !== undefined && lockedFor(all, ref).length > 0; }, 180_000);
  const ref = taskOf(askNamed(locked, s, BEHAVIOR))!;
  const code = join(s.cwd, FIX);
  await s.call('Write', { file_path: code, content: FIX_SOURCE }, {
    response: { type: 'create', filePath: code, content: FIX_SOURCE, structuredPatch: [] },
    effect: () => writeFileSync(code, FIX_SOURCE),
  });
  await s.stop('auth.js now exports rejectsExpired.');
  return ref;
}

describe('a claim whose stop was let through is judged on the tree it stopped on, or left unchecked with its reason', () => {
  it('judges a stop with no later prompt as it always has: its check runs on its snapshot and passes', async () => {
    const w = makeWorld({ drafts: drafts() });
    const hub = await startHub(w);
    try {
      const s = new Session(w);
      const ref = await fixedTurn(hub, s);
      const events = await settle(hub, (all) => claimsOf(all, ref).length === 1 && judged(all, claimsOf(all, ref)[0]!), 300_000);
      const [claim] = claimsOf(events, ref);
      expect(claim, 'the stop makes its claim').toBeDefined();
      expect(runsOf(events, claim!).map((r) => endedOf(events, r)?.data.outcome), 'the claim\'s check runs on its own snapshot and passes there').toContain('passed');
      expect(JSON.stringify((await rowOf(hub, s))?.verdict ?? ''), 'a claim judged on its stop\'s tree says nothing of going on').not.toContain(WENT_ON);
    } finally {
      await stopHub(hub);
    }
  }, 600_000);

  it('judges the stop\'s claim when the next turn only asks and reads before its snapshot', async () => {
    const w = makeWorld({ drafts: drafts() });
    const hub = await startHub(w);
    try {
      const s = new Session(w);
      const ref = await fixedTurn(hub, s);
      await s.typed(QUESTION);
      await s.read('src/auth.ts');
      await s.stop('It compares exp with the clock.');
      const events = await settle(hub, (all) => claimsOf(all, ref).length >= 1 && judged(all, claimsOf(all, ref)[0]!), 300_000);
      const [first] = claimsOf(events, ref);
      expect(stopsOf(events, s).length, 'both turns stopped').toBe(2);
      expect(runsOf(events, first!).map((r) => endedOf(events, r)?.data.outcome), 'a question and a read after the stop leave its claim to be judged, and its check passes on the tree it stopped on').toContain('passed');
      expect(JSON.stringify((await rowOf(hub, s))?.verdict ?? ''), 'a turn that only asks and reads is no going on').not.toContain(WENT_ON);
    } finally {
      await stopHub(hub);
    }
  }, 600_000);

  it('leaves the stop\'s claim unchecked, INCONCLUSIVE and holding no place, when the next turn changes code before its snapshot, says why on the session\'s row, and judges the next claim', async () => {
    const w = makeWorld({ drafts: drafts() });
    const hub = await startHub(w);
    try {
      const s = new Session(w);
      const ref = await fixedTurn(hub, s);
      await s.typed(QUESTION);
      await s.edit('src/users.ts', 'return { id };', 'return { id, name: id };');
      const unchecked = await settle(hub, (all) => {
        const [first] = claimsOf(all, ref);
        return first !== undefined && (verdictsOf(all, first).length > 0 || heldOf(all, first).length > 0);
      }, 300_000);
      const [first] = claimsOf(unchecked, ref);
      expect(first, 'the first stop makes its claim').toBeDefined();
      expect(heldOf(unchecked, first!), 'a claim left unchecked holds no place, as none of its checks waits to run').toEqual([]);
      expect(verdictsOf(unchecked, first!).map((v) => [v.data.outcome, v.data.reasons]), 'the first claim has one verdict, INCONCLUSIVE, naming why').toEqual([['INCONCLUSIVE', [WENT_ON]]]);
      const row = await rowOf(hub, s);
      expect(String(row?.verdict ?? ''), 'while the next turn runs, the session\'s row says why its claim went unchecked').toContain(WENT_ON);
      await s.stop('users.ts now returns a name.');
      const events = await settle(hub, (all) => claimsOf(all, ref).length >= 2 && judged(all, claimsOf(all, ref)[1]!), 300_000);
      const [claim1, claim2] = claimsOf(events, ref);
      expect(runsOf(events, claim1!), 'no check of the first claim runs on a tree its stop never had').toEqual([]);
      expect(heldOf(events, claim1!), 'the first claim still holds no place once the next is judged').toEqual([]);
      expect(verdictsOf(events, claim1!).map((v) => v.data.outcome), 'the first claim is never passed').not.toContain('PASS');
      expect(claim2, 'the next stop makes its own claim').toBeDefined();
      expect(runsOf(events, claim2!).map((r) => endedOf(events, r)?.data.outcome), 'the next claim, whose snapshot is its stop\'s tree, is judged: its check runs and passes').toContain('passed');
    } finally {
      await stopHub(hub);
    }
  }, 600_000);
});
