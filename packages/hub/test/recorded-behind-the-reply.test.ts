import { createHash } from 'node:crypto';
import { chmodSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { openEvidenceStore } from '@deepbuild/evidence';
import { openRecord, type Connection, type EventInput } from '@deepbuild/record';
import { docSpec } from '../src/doc-checks.js';
import { HubCanvas } from '../src/hub-canvas.js';
import { Libraries } from '../src/libraries.js';
import { rootOf } from '../src/paths.js';

const DOC = '01JB1790D00000000000000051';
const OTHER = '01JB1790D00000000000000052';
const AGENT = { session: 'drawing' };
const YOU: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const unasked = async (): Promise<never> => { throw Error('the board asks no library for anything'); };
const IMAGE = new TextEncoder().encode('an image the board names');
const BOARD = {
  format: 1, profile: 'board', title: 'A board', description: 'A board with one asset.', size: [320, 200],
  assets: { image: { sha256: createHash('sha256').update(IMAGE).digest('hex'), license: { id: 'cc0', terms: 'CC0 1.0', shareable: true, credit: 'a hub test' } } },
  items: { card: { id: 'card', kind: 'rect@1', name: 'Card', order: 'a0', params: { box: [0, 0, 40, 40], paint: { fill: { role: 'ink' } } } } },
};
const VALID = docSpec({ kind: 'document.validate', doc: DOC, input: {} }, undefined);

interface Shown {
  canvas: HubCanvas; synced: string[]; unrecorded: string[]; told: string[];
  finish: () => void; fail: (error: Error) => void;
  show: (doc?: string) => ReturnType<HubCanvas['show']>; revisions: () => Promise<unknown[]>; settled: () => Promise<unknown>; checked: () => ReturnType<HubCanvas['documentCheck']>;
}

async function inALockedFolder<T>(folder: string, work: () => Promise<T>): Promise<T> {
  chmodSync(folder, 0o555);
  try { return await work(); } finally { chmodSync(folder, 0o755); }
}

async function whileTheFirstSyncWaits(body: (shown: Shown) => Promise<void>, documents: 'writable' | 'unwritable after the reply' = 'writable'): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'behind-the-reply-'));
  const root = rootOf(dir);
  const now = Date.now;
  const store = await openEvidenceStore({ root: root.evidence, now });
  const record = await openRecord({ path: join(dir, 'record.db'), now, evidence: store });
  await store.connect({ role: 'deepbuild', via: 'job' }).put({ bytes: IMAGE, kind: 'file', source: 'test', redaction: 'complete', license: { name: 'session', allows: [] } });
  const synced: string[] = [];
  const unrecorded: string[] = [];
  const told: string[] = [];
  const left: Promise<unknown>[] = [];
  let finish!: () => void;
  let fail!: (error: Error) => void;
  const waits = [new Promise<void>((resolve, reject) => { finish = resolve; fail = reject; })];
  waits[0]!.catch(() => undefined);
  const libraries = new Libraries({ root: dir, now, host: () => undefined, keep: unasked, keepFile: unasked, has: unasked, raise: unasked });
  const canvas = new HubCanvas({
    root, now, held: [], plant: undefined, doneSpec: () => undefined, libraries: () => libraries, extensions: () => undefined,
    sessions: () => new Map([[AGENT.session, { id: AGENT.session, thread: 'drawing', agent: 'claude-code', pid: 0, start: '', ended: false }]]),
    record: () => record, store: () => ({ ...store, connect: (peer) => {
      const writer = store.connect(peer);
      return { ...writer, put: async (request) => 'bytes' in request && request.kind === 'canvas.revision' && documents !== 'writable'
        ? inALockedFolder(join(root.evidence, createHash('sha256').update(request.bytes).digest('hex').slice(0, 2)), () => writer.put(request)) : writer.put(request) };
    }, sync: async (named) => { synced.push(...named); await waits.pop(); await store.sync(named); } }),
    evidence: { stored: async (put) => { if (put.status !== 'stored') throw Error(put.reason); return put.evidence; } },
    events: {
      append: async (connection, input: EventInput) => { await record.append(connection, input); }, connection: () => YOU, agentConnection: () => YOU,
      behind: (work, what) => void left.push(work.catch((error: Error) => unrecorded.push(`${what}: ${error.message}`))),
    },
    agentAbove: async () => undefined, hear: (session, text) => void told.push(`${session}: ${text}`),
  });
  try {
    await body({
      canvas, synced, unrecorded, told, finish, fail,
      show: (doc = DOC) => canvas.show(AGENT, { doc, document: BOARD, include: ['issues'] }),
      revisions: async () => (await record.read({ after: 0, kinds: ['doc.patched'] })).map((event) => event.evidence),
      settled: () => Promise.all(left),
      checked: () => canvas.documentCheck({ run: 'run:1', check: 'valid', claim: 'claim:1' }, VALID),
    });
  } finally {
    finish();
    canvas.close();
    await record.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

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
