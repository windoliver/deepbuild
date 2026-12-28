import { afterAll, describe, expect, it } from 'vitest';
import { AC } from './criteria.ts';
import {
  archivePass, BOUND, commitsOf, expectBoundedCommits, mb, messagesOf, openLedger, openWorld, removeTemps, talk, textBytes, turns, ulid, watchRows, writeTranscript,
  type Step, type Transcript, type World,
} from './helpers.ts';
import { oneCommitRefresh } from './planted.ts';

afterAll(removeTemps);

const LONG = '3476a003-0000-4000-a000-000000000001';
const MESSAGES = 1600;

async function archivedNeverIndexed(): Promise<{ w: World; t: Transcript }> {
  const w = await openWorld();
  const t = writeTranscript(w, LONG, talk('tok', 1, MESSAGES, 2000));
  await archivePass(w);
  return { w, t };
}
async function commitsWatched(w: World, session: string, refresh: () => Promise<void>): Promise<{ commits: ReturnType<typeof commitsOf>; total: number; text: number }> {
  const watch = watchRows(w.ledger, session);
  let steps: Step[] = [];
  try {
    await refresh();
  } finally {
    steps = await watch.stop();
  }
  const sizes = textBytes(await messagesOf(w, session));
  return { commits: commitsOf(steps, sizes), total: sizes.length, text: sizes.reduce((sum, size) => sum + size, 0) };
}

describe(`${AC(3)} the first index of a session larger than the bound is made in bounded commits, and the log's appends go between them`, () => {
  it(`${AC(3)} each commit of the first index holds at most the bound of text`, async () => {
    const { w, t } = await archivedNeverIndexed();
    try {
      const seen = await commitsWatched(w, t.session, () => w.record.indexTranscripts());
      expect(seen.text, `the fixture: the session holds over three times the bound (${mb(seen.text)})`).toBeGreaterThan(3 * BOUND);
      expectBoundedCommits(seen.commits, seen.total, `${AC(3)} the first index of session:${t.session}`);
    } finally {
      await w.close();
    }
  }, 600_000);

  it(`${AC(3)} an event appended while the first index runs is committed between two of its commits`, async () => {
    const { w, t } = await archivedNeverIndexed();
    const ledger = openLedger(w.ledger);
    try {
      const watch = watchRows(w.ledger, t.session);
      let running = true;
      const refresh = w.record.indexTranscripts().finally(() => { running = false; });
      const heldAtAppend = await watch.firstStep(refresh);
      const id = ulid(w.now());
      const appended = w.record.append({ writer: 'hook', actor: 'you', scope: 'you', session: 'sb3476' }, { v: 1, id, kind: 'session.start', ts: w.now(), data: { agent: 'claude-code', worktree: '/tmp/dh3476-work/shop', branch: 'main', thread: 'sb3476' } });
      while (!ledger.holdsEvent(id) && running) await turns(1);
      const ranAtCommit = running;
      const heldAtCommit = ledger.count(t.session);
      await appended;
      await refresh;
      await watch.stop();
      expect(ledger.holdsEvent(id), 'the event is in the log').toBe(true);
      const total = ledger.count(t.session);
      if (!(heldAtAppend > 0 && heldAtCommit < total && ranAtCommit)) {
        throw Error(`${AC(3)} the event was not committed between two commits of the first index: the index held ${heldAtAppend} of the session's ${total} messages at its first commit, when the event was appended, and ${heldAtCommit} of ${total} when the event was in the log${ranAtCommit ? '' : ', after the refresh had ended'}`);
      }
    } finally {
      ledger.close();
      await w.close();
    }
  }, 600_000);

  it(`${AC(3)} (planted) a refresh that puts the session in one commit fails, naming the commit's size`, async () => {
    const { w, t } = await archivedNeverIndexed();
    try {
      const seen = await commitsWatched(w, t.session, () => oneCommitRefresh(w));
      let said = '';
      try {
        expectBoundedCommits(seen.commits, seen.total, `${AC(3)} the planted refresh`);
      } catch (error) {
        said = (error as Error).message;
      }
      expect(said, 'the criterion fails on the planted refresh, naming the commit\'s size').toMatch(/a commit held \d+\.\d\d MB of text \(messages 1 to 1600 of 1600\), over the bound of 1\.00 MB/);
      expect(Number(/a commit held (\d+\.\d\d) MB of text/.exec(said)?.[1]), 'the size named is the whole session\'s text').toBeCloseTo(seen.text / 1_000_000, 1);
    } finally {
      await w.close();
    }
  }, 600_000);
});
