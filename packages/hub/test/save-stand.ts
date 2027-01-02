import { createHash } from 'node:crypto';
import { chmodSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openEvidenceStore } from '@deepbuild/evidence';
import { openRecord, type Connection, type EventInput, type RecordStore } from '@deepbuild/record';
import { docSpec, type Revision } from '../src/doc-checks.js';
import { HubCanvas } from '../src/hub-canvas.js';
import { Libraries } from '../src/libraries.js';
import { rootOf } from '../src/paths.js';

export const DOC = '01JB1790D00000000000000051';
export const AGENT = { session: 'drawing' };
const YOU: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const unasked = async (): Promise<never> => { throw Error('the board asks no library for anything'); };
const IMAGE = new TextEncoder().encode('an image the board names');
export const BOARD = {
  format: 1, profile: 'board', title: 'A board', description: 'A board with one asset.', size: [320, 200],
  assets: { image: { sha256: createHash('sha256').update(IMAGE).digest('hex'), license: { id: 'cc0', terms: 'CC0 1.0', shareable: true, credit: 'a hub test' } } },
  items: { card: { id: 'card', kind: 'rect@1', name: 'Card', order: 'a0', params: { box: [0, 0, 40, 40], paint: { fill: { role: 'ink' } } } } },
};
const validOf = (at: Revision | undefined) => docSpec({ kind: 'document.validate', doc: DOC, input: {} }, at);

type Append = (record: RecordStore, connection: Connection, input: EventInput) => Promise<unknown>;
interface Held { reached: Promise<void>; finish: () => void; fail: (error: Error) => void }
interface Wait { begin: () => void; over: Promise<void> }

async function inALockedFolder<T>(folder: string, work: () => Promise<T>): Promise<T> {
  chmodSync(folder, 0o555);
  try { return await work(); } finally { chmodSync(folder, 0o755); }
}

export async function hubAt(dir: string, documents: 'writable' | 'unwritable after the reply' = 'writable', append: Append = (record, connection, input) => record.append(connection, input)) {
  const root = rootOf(dir);
  const now = Date.now;
  const store = await openEvidenceStore({ root: root.evidence, now });
  const record = await openRecord({ path: join(dir, 'record.db'), now, evidence: store });
  await store.connect({ role: 'deepbuild', via: 'job' }).put({ bytes: IMAGE, kind: 'file', source: 'test', redaction: 'complete', license: { name: 'session', allows: [] } });
  const synced: string[] = [];
  const unrecorded: string[] = [];
  const told: string[] = [];
  const left: Promise<unknown>[] = [];
  const waits: Wait[] = [];
  const libraries = new Libraries({ root: dir, now, host: () => undefined, keep: unasked, keepFile: unasked, has: unasked, raise: unasked });
  const canvas = new HubCanvas({
    root, now, held: [], plant: undefined, doneSpec: () => undefined, libraries: () => libraries, extensions: () => undefined,
    sessions: () => new Map([[AGENT.session, { id: AGENT.session, thread: 'drawing', agent: 'claude-code', pid: 0, start: '', ended: false }]]),
    record: () => record, store: () => ({ ...store, connect: (peer) => {
      const writer = store.connect(peer);
      return { ...writer, put: async (request) => 'bytes' in request && request.kind === 'canvas.revision' && documents !== 'writable'
        ? inALockedFolder(join(root.evidence, createHash('sha256').update(request.bytes).digest('hex').slice(0, 2)), () => writer.put(request)) : writer.put(request) };
    }, sync: async (named) => {
      synced.push(...named);
      const wait = waits.pop();
      wait?.begin();
      await wait?.over;
      await store.sync(named);
    } }),
    evidence: { stored: async (put) => { if (put.status !== 'stored') throw Error(put.reason); return put.evidence; } },
    events: {
      append: async (connection, input: EventInput) => { await append(record, connection, input); }, connection: () => YOU, agentConnection: () => YOU,
      behind: (work, what) => void left.push(work.catch((error: Error) => unrecorded.push(`${what}: ${error.message}`))),
    },
    agentAbove: async () => undefined, hear: (session, text) => void told.push(`${session}: ${text}`),
  });
  return {
    dir, canvas, store, synced, unrecorded, told,
    holdTheNextSync: (): Held => {
      let held!: Omit<Held, 'reached'>;
      let begin!: () => void;
      const reached = new Promise<void>((resolve) => { begin = resolve; });
      const over = new Promise<void>((resolve, reject) => { held = { finish: resolve, fail: reject }; });
      over.catch(() => undefined);
      waits.push({ begin, over });
      return { reached, ...held };
    },
    show: (doc = DOC, document: object = BOARD) => canvas.show(AGENT, { doc, document, include: ['issues'] }),
    revisions: async () => (await record.read({ after: 0, kinds: ['doc.patched'] })).map((event) => event.evidence),
    settled: () => Promise.all(left),
    checked: (at?: Revision) => canvas.documentCheck({ run: 'run:1', check: 'valid', claim: 'claim:1' }, validOf(at)),
    close: async () => { canvas.close(); await record.close(); },
  };
}
export type SavingHub = Awaited<ReturnType<typeof hubAt>>;

export async function inAFolder<T>(work: (dir: string) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'behind-the-reply-'));
  try { return await work(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

export const whileTheFirstSyncWaits = (body: (shown: SavingHub & Held) => Promise<void>, documents: 'writable' | 'unwritable after the reply' = 'writable'): Promise<void> => inAFolder(async (dir) => {
  const hub = await hubAt(dir, documents);
  const first = hub.holdTheNextSync();
  try { await body({ ...hub, ...first }); } finally { first.finish(); await hub.close(); }
});
