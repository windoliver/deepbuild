import { expect, it, vi } from 'vitest';
import type { CheckKinds } from '../src/checks-port.js';
import { docSpec, PLAYTEST_PLUGIN } from '../src/doc-checks.js';
import { PlayedChecks } from '../src/played-checks.js';
import { AGENT, BOARD, DOC, whileTheFirstSyncWaits } from './save-stand.js';

const OTHER = '01JB1790D00000000000000052';

it('a show is answered while its files are still being synced, and its event is recorded once they are', () => whileTheFirstSyncWaits(async (w) => {
  const reply = await w.show();
  expect([reply.outcome, reply.rev], JSON.stringify(reply)).toEqual(['presented', 1]);
  expect(await w.revisions(), 'no event before the sync').toEqual([]);
  const askedEarly = w.canvas.docRevision(DOC);
  w.finish();
  await w.settled();
  const revision = await askedEarly;
  expect(revision?.rev, 'a reader that asked before the sync ended sees the revision').toBe(1);
  expect(await w.revisions(), 'the event names the document and its listing').toEqual([[revision?.hash, reply.closure]]);
  expect(w.synced).toEqual(expect.arrayContaining([revision?.hash, reply.closure, BOARD.assets.image.sha256]));
  expect(w.told).toEqual([]);
}), 60_000);

it('after the reply the document is synced where it is, not written again: a folder that takes no more files loses no revision', () => whileTheFirstSyncWaits(async (w) => {
  const reply = await w.show();
  expect(reply.outcome, JSON.stringify(reply)).toBe('presented');
  w.finish();
  await w.settled();
  expect([w.unrecorded, w.told]).toEqual([[], []]);
  expect(await w.revisions()).toEqual([[expect.any(String), reply.closure]]);
}, 'unwritable after the reply'), 60_000);

it('the first show of another document is answered while the first document is still being synced', () => whileTheFirstSyncWaits(async (w) => {
  await w.show();
  const other = await Promise.race([w.show(OTHER), new Promise((late) => { setTimeout(late, 20_000, 'no answer while the first document is synced'); })]); // deadline: a show that waits for the first document's sync never answers
  expect(other).toMatchObject({ outcome: 'presented', rev: 1 });
  expect(await w.revisions()).toEqual([]);
}), 60_000);

it('a revision whose files could not be synced is not recorded: its agent is told, no check of it passes, and showing it again saves it as the next', () => whileTheFirstSyncWaits(async (w) => {
  const reply = await w.show();
  expect(reply.outcome, JSON.stringify(reply)).toBe('presented');
  w.fail(Error('the disk is gone'));
  await w.settled();
  expect(await w.revisions()).toEqual([]);
  expect(w.unrecorded).toEqual([`revision 1 of doc:${DOC}: the disk is gone`]);
  expect(w.told, 'the agent is told once').toEqual([expect.stringMatching(new RegExp(`^${AGENT.session}: .*doc:${DOC} rev 1 .*the disk is gone`))]);
  const unsaved = await w.checked();
  expect(unsaved.outcome, unsaved.stdout).toBe('missing');
  expect(unsaved.failures[0]?.message).toContain('revision_unrecorded');

  expect([(await w.show()).rev, await w.settled().then(() => w.revisions())]).toEqual([2, [expect.any(Array)]]);
  const saved = await w.checked();
  expect(saved.outcome, saved.stdout).toBe('passed');
}), 60_000);

it('while a later revision could not be saved, a check of the document is of that one and never of the saved one before it', () => whileTheFirstSyncWaits(async (w) => {
  await w.show();
  w.finish();
  await w.settled();
  expect((await w.canvas.docRevision(DOC))?.rev).toBe(1);

  const second = w.holdTheNextSync();
  const reply = await w.show(DOC, { ...BOARD, title: 'A board, changed' });
  expect([reply.outcome, reply.rev], JSON.stringify(reply)).toEqual(['presented', 2]);
  second.fail(Error('the disk is gone'));
  await w.settled();
  expect((await w.canvas.docRevision(DOC))?.rev, 'the revision a check is asked of').toBe(2);
  expect((await w.checked()).failures[0]?.message).toContain('revision_unrecorded');

  expect((await w.show(DOC, { ...BOARD, title: 'A board, changed' })).rev).toBe(3);
  await w.settled();
  expect((await w.canvas.docRevision(DOC))?.rev).toBe(3);
  const saved = await w.checked();
  expect(saved.outcome, saved.stdout).toBe('passed');
}), 60_000);

it('a check asked of a later revision that could not be saved stays blocked after the canvas core starts again and holds only the saved one', () => whileTheFirstSyncWaits(async (w) => {
  await w.show();
  w.finish();
  await w.settled();
  const second = w.holdTheNextSync();
  expect((await w.show(DOC, { ...BOARD, title: 'A board, changed' })).rev).toBe(2);
  second.fail(Error('the disk is gone'));
  await w.settled();
  const lost = await w.canvas.docRevision(DOC);
  expect(lost?.rev).toBe(2);

  w.canvas.close();
  await vi.waitFor(async () => expect((await w.show(OTHER)).outcome).toBe('presented'), { timeout: 30_000, interval: 50 });
  await w.settled();
  const held = await w.checked();
  expect(held.evidence[0], 'the core that started again holds the saved revision').toContain(`doc:${DOC}@1 `);
  const checked = await w.checked(lost);
  expect(checked.outcome, checked.stdout).toBe('missing');
  expect(checked.failures[0]?.message).toContain('revision_unrecorded');
}), 60_000);

it('a revision that could not be saved is not played: its played check is blocked, never failed, also once a later one is saved, which is played', () => whileTheFirstSyncWaits(async (w) => {
  await w.show();
  w.fail(Error('the disk is gone'));
  await w.settled();
  const lost = await w.canvas.docRevision(DOC);
  expect(lost?.rev).toBe(1);
  const unasked = (): never => { throw Error('a played check of an unsaved revision asks for nothing'); };
  const checks = new PlayedChecks({
    safe: () => true, extensions: () => undefined, raw: unasked, asks: unasked, connection: unasked, agentOf: unasked, canvasCheck: unasked, now: Date.now,
    registry: async () => ['logic'], kinds: async () => ({ plugin: () => PLAYTEST_PLUGIN }) as unknown as CheckKinds, unsaved: (spec) => w.canvas.unsavedCheck(spec),
  });
  const checkOf = (at: typeof lost) => checks.documentCheck({ run: 'run:1', check: 'played', claim: 'claim:1' }, docSpec({ kind: 'game.playtest', doc: DOC, input: {} }, at),
    async () => ({ outcome: 'failed', testsRun: 1, failures: [], evidence: [], read: [], mask: null }));
  const played = await checkOf(lost);
  expect(played.outcome, played.stdout).toBe('missing');
  expect(played.failures[0]?.message).toContain('revision_unrecorded');

  await w.show();
  await w.settled();
  const saved = await w.canvas.docRevision(DOC);
  expect(saved?.rev).toBe(2);
  expect((await checkOf(lost)).outcome, 'the lost revision, asked of after a later one is saved').toBe('missing');
  expect((await checkOf(saved)).outcome, 'the saved one is played').toBe('failed');
}), 60_000);
