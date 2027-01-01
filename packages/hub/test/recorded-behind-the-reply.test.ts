import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { openEvidenceStore } from '@deepbuild/evidence';
import { openRecord, type Connection, type EventInput } from '@deepbuild/record';
import { HubCanvas } from '../src/hub-canvas.js';
import { Libraries } from '../src/libraries.js';
import { rootOf } from '../src/paths.js';

const DOC = '01JB1790D00000000000000051';
const YOU: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const unasked = async (): Promise<never> => { throw Error('the board asks no library for anything'); };
const IMAGE = new TextEncoder().encode('an image the board names');
const BOARD = {
  format: 1, profile: 'board', title: 'A board', description: 'A board with one asset.', size: [320, 200],
  assets: { image: { sha256: createHash('sha256').update(IMAGE).digest('hex'), license: { id: 'cc0', terms: 'CC0 1.0', shareable: true, credit: 'a hub test' } } },
  items: { card: { id: 'card', kind: 'rect@1', name: 'Card', order: 'a0', params: { box: [0, 0, 40, 40], paint: { fill: { role: 'ink' } } } } },
};

async function shownWhileItsSyncWaits(ends: (sync: { finish: () => void; fail: (error: Error) => void }) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'behind-the-reply-'));
  const root = rootOf(dir);
  const now = Date.now;
  const store = await openEvidenceStore({ root: root.evidence, now });
  const record = await openRecord({ path: join(dir, 'record.db'), now, evidence: store });
  await store.connect({ role: 'deepbuild', via: 'job' }).put({ bytes: IMAGE, kind: 'file', source: 'test', redaction: 'complete', license: { name: 'session', allows: [] } });
  const synced: string[] = [];
  const unrecorded: string[] = [];
  const left: Promise<unknown>[] = [];
  let finish!: () => void;
  let fail!: (error: Error) => void;
  const held = new Promise<void>((resolve, reject) => { finish = resolve; fail = reject; });
  const libraries = new Libraries({ root: dir, now, host: () => undefined, keep: unasked, keepFile: unasked, has: unasked, raise: unasked });
  const canvas = new HubCanvas({
    root, now, held: [], plant: undefined, doneSpec: () => undefined, libraries: () => libraries, extensions: () => undefined, sessions: () => new Map(),
    record: () => record, store: () => ({ ...store, sync: async (named) => { synced.push(...named); await held; await store.sync(named); } }),
    evidence: { stored: async (put) => { if (put.status !== 'stored') throw Error(put.reason); return put.evidence; } },
    events: {
      append: async (connection, input: EventInput) => { await record.append(connection, input); }, connection: () => YOU, agentConnection: () => YOU,
      behind: (work, what) => void left.push(work.catch((error: Error) => unrecorded.push(`${what}: ${error.message}`))),
    },
    agentAbove: async () => undefined, hear: () => undefined,
  });
  const revisions = async () => (await record.read({ after: 0, kinds: ['doc.patched'] })).map((event) => event.evidence);
  try {
    const reply = await canvas.show({ you: true }, { doc: DOC, document: BOARD, include: ['issues'] });
    const atReply = await revisions();
    const askedEarly = canvas.docRevision(DOC);
    ends({ finish, fail });
    await Promise.all(left);
    return { reply, atReply, synced, unrecorded, after: await revisions(), revision: await askedEarly };
  } finally {
    finish();
    canvas.close();
    await record.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

it('a show is answered while its files are still being synced, and its event is recorded once they are', async () => {
  const shown = await shownWhileItsSyncWaits(({ finish }) => finish());
  expect([shown.reply.outcome, shown.reply.rev], JSON.stringify(shown.reply)).toEqual(['presented', 1]);
  expect(shown.atReply, 'no event before the sync').toEqual([]);
  expect(shown.revision?.rev, 'a reader that asked before the sync ended sees the revision').toBe(1);
  expect(shown.after, 'the event names the document and its listing').toEqual([[shown.revision?.hash, shown.reply.closure]]);
  expect(shown.synced).toEqual(expect.arrayContaining([shown.revision?.hash, shown.reply.closure, BOARD.assets.image.sha256]));
}, 60_000);

it('a revision whose files could not be synced is not recorded, and the hub is told why', async () => {
  const shown = await shownWhileItsSyncWaits(({ fail }) => fail(Error('the disk is gone')));
  expect(shown.reply.outcome, JSON.stringify(shown.reply)).toBe('presented');
  expect(shown.after).toEqual([]);
  expect(shown.unrecorded).toEqual([`revision 1 of doc:${DOC}: the disk is gone`]);
}, 60_000);
