// Regression tests for #2539: untilSync settles once a sync of stored evidence starts, and never for a FULL commit whose
// hashes name nothing the store holds (a decision's key), which has no file to sync; a hook's reply waiting for a typed
// rule's save stops waiting on it (#2066's read after the reply).
import { expect, it } from 'vitest';
import { openRecord, testStorage } from '../src/index.js';
import { core, event, hook, seqAt, T0, ulidAt } from './events.js';
import { claimed, evidenceStore, gatedRecord, open, verdictOf, watched } from './evidence-sync.js';

/** `p`'s value, or 'waiting' when it hasn't settled in 30 s. */
// deadline: a promise the record holds back fails its test's assertion, naming it, not its timeout
const settled = <T>(p: Promise<T>): Promise<T | 'waiting'> => Promise.race([p, new Promise<'waiting'>((done) => setTimeout(() => done('waiting'), 30_000).unref())]);

it('untilSync settles once a FULL commit starts syncing stored evidence, before that sync ends (#2539)', async () => {
  const { r, release, sha } = await gatedRecord();
  open.push(r);
  const { S, claim } = await claimed(r, T0);
  const waiting = r.untilSync!();
  const verdict = r.append(core(S), verdictOf(claim, T0 + 20, sha));
  try {
    const verdictYet = watched(verdict);
    expect(await settled(waiting.then(() => 'started')), 'a sync of a stored file wakes what waits for one').toBe('started');
    // Another session's event commits meanwhile, so a verdict that didn't wait would have landed first.
    await settled(r.append(hook(ulidAt(T0 + 30)), event('session.start', T0 + 30, undefined)));
    expect(verdictYet.settled, 'the verdict itself still waits for its sync').toBe(false);
  } finally {
    release();
  }
  await verdict;
}, 60_000);

it('untilSync stays waiting through a FULL commit whose hash names nothing the store holds (#2539)', async () => {
  const { r, release } = await gatedRecord();
  open.push(r);
  release();
  const { S, claim } = await claimed(r, T0);
  const woken = watched(r.untilSync!());
  // A digest that is no stored file, as a decision's key is: the commit is FULL and names it, with nothing to sync.
  await r.append(core(S), verdictOf(claim, T0 + 20, 'ab'.repeat(32)));
  // What a commit's sync wakes, it wakes as the commit starts: well before the one after it has landed.
  await r.append(hook(S), event('user.ask', T0 + 30, seqAt(T0 + 30), { msg: 2 }));
  expect(woken.settled, 'a commit with no file to sync wakes nothing').toBe(false);
});

it('a store that can\'t read a named hash back leaves the FULL commit as its sync decides it (#2539)', async () => {
  const store = await evidenceStore();
  // A joined copy whose manifest reads back wrong: get refuses it, while its sync finds nothing to sync.
  const r = await openRecord({ path: 'record.db', now: () => T0, storage: testStorage(), evidence: { ...store, get: async () => { throw Error('corrupt manifest'); } }, commitEach: true });
  open.push(r);
  const { S, claim } = await claimed(r, T0);
  const verdict = await r.append(core(S), verdictOf(claim, T0 + 20, 'cd'.repeat(32)));
  expect(verdict.log_pos, 'the verdict is in the log').toBeGreaterThan(0);
});
