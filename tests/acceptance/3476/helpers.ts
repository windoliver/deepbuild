import { appendFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import Database from 'better-sqlite3';
import { shipped, transcriptReaders } from '../../../packages/adapters/src/index.ts';
import { openArchive, type Archive } from '../../../packages/archive/src/index.ts';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openEvidenceStore, type EvidenceStore } from '../../../packages/evidence/src/index.ts';
import { foldText, letters, openRecord, openRecordReader, ulid, type Connection, type Event, type Message, type RecordStore } from '../../../packages/record/src/index.ts';

export { foldText, letters, ulid };
export type { Message };

export const MB = 1_000_000;
export const BOUND = MB;
export const HOUR = 3_600_000;
export const T0 = Date.UTC(2026, 10, 2, 9, 0, 0);
export const ARCHIVE: Connection = { writer: 'ext:deepbuild/archive', actor: 'you', scope: 'you' };
export const mb = (bytes: number): string => `${(bytes / MB).toFixed(2)} MB`;

for (const key of Object.keys(process.env)) {
  if (key.startsWith('CLAUDE') || key.startsWith('CODEX') || key.startsWith('DEEP_') || key === 'AI_AGENT') delete process.env[key];
}
const made: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(`/tmp/dh3476-${tag}-`));
  made.push(dir);
  return dir;
}
process.env.HOME = tempDir('home');
export function removeTemps(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export interface StoreRead { how: string; sha: string; bytes: number }
export interface Reads { list: StoreRead[]; bytes(): number; clear(): void }
const isBytes = (value: unknown): value is Uint8Array => value instanceof Uint8Array;
const isAsyncIterable = (value: unknown): value is AsyncIterable<unknown> => typeof value === 'object' && value !== null && Symbol.asyncIterator in value;

export function countingReads(store: EvidenceStore): { store: EvidenceStore; reads: Reads } {
  const list: StoreRead[] = [];
  const counted = (how: string, sha: string, value: unknown): unknown => {
    if (isBytes(value)) {
      list.push({ how, sha, bytes: value.byteLength });
      return value;
    }
    if (value instanceof Promise) return value.then((settled: unknown) => counted(how, sha, settled));
    if (isAsyncIterable(value)) {
      const entry = { how, sha, bytes: 0 };
      const pieces = value;
      list.push(entry);
      return (async function* () {
        for await (const piece of pieces) {
          if (isBytes(piece)) entry.bytes += piece.byteLength;
          yield piece;
        }
      })();
    }
    return value;
  };
  const wrapped = new Proxy(store, {
    get(target, key) {
      const member = Reflect.get(target, key, target) as unknown;
      if (typeof member !== 'function' || key === 'connect') return member;
      return (...args: unknown[]) => counted(String(key), typeof args[0] === 'string' ? args[0] : '', (member as (...a: unknown[]) => unknown).apply(target, args));
    },
  });
  return { store: wrapped, reads: { list, bytes: () => list.reduce((sum, read) => sum + read.bytes, 0), clear: () => { list.length = 0; } } };
}

export interface World {
  home: string;
  root: string;
  ledger: string;
  now(): number;
  tick(ms: number): number;
  store: EvidenceStore;
  recordStore: EvidenceStore;
  reads: Reads;
  record: RecordStore;
  archive: Archive;
  close(): Promise<void>;
}
export async function openWorld(): Promise<World> {
  const home = join(tempDir('w'), 'home');
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true });
  let at = T0;
  const now = (): number => at;
  const store = await openEvidenceStore({ root: join(root, 'evidence'), now });
  const counting = countingReads(store);
  const ledger = join(root, 'ledger.db');
  const record = await openRecord({ path: ledger, now, evidence: counting.store, readers: transcriptReaders });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const archive = await openArchive({ record, evidence: store, asks, adapters: shipped(), env: { HOME: home }, connection: ARCHIVE, now });
  return { home, root, ledger, now, tick: (ms) => (at += ms), store, recordStore: counting.store, reads: counting.reads, record, archive, close: () => record.close() };
}
export async function archivePass(w: World): Promise<void> {
  w.tick(HOUR);
  await w.archive.pass();
}

export interface Said { uuid: string; text: string }
export interface Transcript { id: string; session: string; path: string; said: Said[] }
const CWD = '/tmp/dh3476-work/shop';
const claudeLine = (id: string, m: Said, k: number, parent: string | null): string => JSON.stringify({
  parentUuid: parent, isSidechain: false, type: 'user', message: { role: 'user', content: m.text }, uuid: m.uuid,
  timestamp: new Date(T0 + k * 1000).toISOString(), userType: 'external', entrypoint: 'cli', cwd: CWD, sessionId: id, version: '2.1.304', gitBranch: 'main',
});
const linesOf = (id: string, said: readonly Said[], from: number, parent: string | null): string =>
  said.map((m, k) => `${claudeLine(id, m, from + k, k ? said[k - 1]!.uuid : parent)}\n`).join('');
export function writeTranscript(w: World, id: string, said: readonly Said[]): Transcript {
  const path = join(w.home, '.claude', 'projects', CWD.replace(/[^0-9A-Za-z]/g, '-'), `${id}.jsonl`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, linesOf(id, said, 0, null));
  return { id, session: letters(id), path, said: [...said] };
}
export function appendTranscript(t: Transcript, said: readonly Said[]): void {
  appendFileSync(t.path, linesOf(t.id, said, t.said.length, t.said.at(-1)?.uuid ?? null));
  t.said.push(...said);
}
export function rewriteTranscript(t: Transcript, said: readonly Said[]): void {
  writeFileSync(t.path, linesOf(t.id, said, 0, null));
  t.said.splice(0, t.said.length, ...said);
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const VOCAB = ('amber basil cedar delta ember fable garnet harbor island jasper kettle linen meadow nickel orchard pebble quartz raven saddle timber '
  + 'umber velvet willow yarrow zephyr anchor beacon canyon dune estuary fjord glacier heath inlet juniper knoll lagoon marsh nimbus oasis prairie '
  + 'quarry ridge savanna tundra upland valley wetland the a of and to in is it was for on with as at by from this that we they will can').split(' ');
export const wordOf = (tag: string, k: number): string => `${tag}${String(k).padStart(6, '0')}end`;
export const ownWord = (text: string): string => {
  const found = /[a-z]{3}\d{6}end/.exec(text)?.[0];
  if (!found) throw Error(`BLOCKED: a fixture message holds no word of its own: ${text.slice(0, 80)}`);
  return found;
};
export function talk(tag: string, from: number, to: number, bytes: number, uuid: (k: number) => string = (k) => `m${k}`): Said[] {
  return Array.from({ length: to - from + 1 }, (_, i) => {
    const k = from + i;
    const rng = mulberry32(3476 * 7919 + k * 31 + tag.charCodeAt(0));
    let text = wordOf(tag, k);
    while (text.length < bytes) text += ` ${VOCAB[Math.floor(rng() * VOCAB.length)]!}`;
    return { uuid: uuid(k), text };
  });
}

export async function messagesOf(w: World, session: string): Promise<Message[]> {
  return (await w.record.transcript(session)) ?? [];
}
export const textBytes = (messages: readonly Message[]): number[] => messages.map((m) => Buffer.byteLength(m.text, 'utf8'));

export interface Copy { evidence: string; parts: string[]; bytes: number }
export async function copyOf(w: World, session: string): Promise<Copy> {
  let newest: Event | undefined;
  for (let after = 0; ;) {
    const page = await w.record.read({ after, limit: 1000, kinds: ['transcript.archived'] });
    if (!page.length) break;
    for (const e of page) if ((e.data as { session?: unknown }).session === `session:${session}`) newest = e;
    after = page[page.length - 1]!.log_pos;
  }
  if (!newest) throw Error(`BLOCKED: no transcript.archived event names session:${session}`);
  const data = newest.data as { evidence?: unknown; parts?: unknown };
  const evidence = String(data.evidence);
  const meta = await w.store.get(evidence);
  if (!meta) throw Error(`BLOCKED: the store doesn't hold ${evidence}, the newest copy of session:${session}`);
  return { evidence, parts: Array.isArray(data.parts) ? data.parts.map(String) : [evidence], bytes: meta.size };
}
export async function partsAdded(w: World, before: Copy, after: Copy): Promise<{ parts: string[]; bytes: number }> {
  if (after.parts.length <= before.parts.length || before.parts.some((part, n) => after.parts[n] !== part)) {
    throw Error(`BLOCKED: the pass didn't record what the transcript gained as parts after the ${before.parts.length} it had: ${after.parts.length} part(s) now`);
  }
  const parts = after.parts.slice(before.parts.length);
  let bytes = 0;
  for (const part of parts) bytes += (await w.store.get(part))?.size ?? Number.NaN;
  if (!Number.isFinite(bytes)) throw Error('BLOCKED: the store holds no size for a part the pass added');
  return { parts, bytes };
}

export interface Ledger {
  held(session: string): number[];
  count(session: string): number;
  version(): number;
  indexState(): string;
  holdsEvent(id: string): boolean;
  close(): void;
}
export function openLedger(path: string): Ledger {
  const db = new Database(path, { readonly: true });
  const orNone = <T>(read: () => T, none: T): T => {
    try {
      return read();
    } catch (error) {
      if (/no such table/.test((error as Error).message)) return none;
      throw error;
    }
  };
  return {
    held: (session) => orNone(() => db.prepare('SELECT rowid FROM archive_messages WHERE session = ? ORDER BY rowid').pluck().all(session) as number[], []),
    count: (session) => orNone(() => db.prepare('SELECT count(*) FROM archive_messages WHERE session = ?').pluck().get(session) as number, 0),
    version: () => db.pragma('data_version', { simple: true }) as number,
    indexState: () => orNone(() => JSON.stringify([
      db.prepare('SELECT * FROM archive_sessions ORDER BY session').all(),
      db.prepare('SELECT count(*) AS rows, min(rowid) AS first, max(rowid) AS last FROM archive_messages').get(),
      db.prepare('SELECT count(*) AS rows FROM archive_text').get(),
    ]), 'no index'),
    holdsEvent: (id) => db.prepare('SELECT 1 FROM events WHERE id = ?').get(id) !== undefined,
    close: () => db.close(),
  };
}

export const turns = async (n: number): Promise<void> => {
  for (let i = 0; i < n; i++) await new Promise<void>((resolve) => { setImmediate(resolve); });
};

export interface Step { rows: number; turn: number }
export interface Watch {
  steps: Step[];
  rows(): number;
  firstStep(ended: Promise<unknown>): Promise<number>;
  stop(): Promise<Step[]>;
}
export function watchRows(ledgerPath: string, session: string): Watch {
  const ledger = openLedger(ledgerPath);
  const steps: Step[] = [{ rows: ledger.count(session), turn: 0 }];
  let version = ledger.version();
  let turn = 0;
  let on = true;
  let stepped: ((rows: number) => void) | undefined;
  const look = (): void => {
    if (!on) return;
    turn++;
    const now = ledger.version();
    if (now !== version) {
      version = now;
      const rows = ledger.count(session);
      if (rows !== steps[steps.length - 1]!.rows) {
        steps.push({ rows, turn });
        stepped?.(rows);
      }
    }
    setImmediate(look);
  };
  setImmediate(look);
  return {
    steps,
    rows: () => ledger.count(session),
    firstStep: (ended) => Promise.race([
      new Promise<number>((resolve) => { if (steps.length > 1) resolve(steps[1]!.rows); else stepped = resolve; }),
      ended.then(async () => { await turns(3); return ledger.count(session); }),
    ]),
    async stop() {
      await turns(3);
      on = false;
      ledger.close();
      return steps;
    },
  };
}

export interface Commit { from: number; to: number; bytes: number }
export function commitsOf(steps: readonly { rows: number }[], sizes: readonly number[]): Commit[] {
  const out: Commit[] = [];
  for (let i = 1; i < steps.length; i++) {
    const from = steps[i - 1]!.rows;
    const to = steps[i]!.rows;
    if (to > from) out.push({ from, to, bytes: sizes.slice(from, to).reduce((sum, size) => sum + size, 0) });
  }
  return out;
}
export function expectBoundedCommits(commits: readonly Commit[], total: number, why: string): void {
  const reached = commits.length ? commits[commits.length - 1]!.to : 0;
  if (reached !== total) throw Error(`${why}: after the refresh the index holds ${reached} of the session's ${total} messages`);
  const text = commits.reduce((sum, c) => sum + c.bytes, 0);
  const over = commits.filter((c) => c.bytes > BOUND && c.to - c.from > 1).sort((a, b) => b.bytes - a.bytes);
  if (!over.length) return;
  const worst = over[0]!;
  throw Error(`${why}: a commit held ${mb(worst.bytes)} of text (messages ${worst.from + 1} to ${worst.to} of ${total}), over the bound of ${mb(BOUND)}; `
    + `the session's ${mb(text)} of text went in ${commits.length} commit(s), ${over.length} over the bound`);
}

export interface Gain {
  session: string;
  copyBytes: number;
  addedBytes: number;
  addedMessages: number;
  messages: number;
  heldBefore: number;
  heldAfter: number;
  put: number;
  putAgain: number;
  readBytes: number;
}
export function rowsPut(heldBefore: readonly number[], heldAfter: readonly number[]): { put: number; putAgain: number } {
  const before = new Set(heldBefore);
  const after = new Set(heldAfter);
  return { put: heldAfter.filter((row) => !before.has(row)).length, putAgain: heldBefore.filter((row) => !after.has(row)).length };
}
export function expectGainOnly(g: Gain, why: string): void {
  if (g.heldAfter !== g.messages) throw Error(`${why}: after the refresh the index holds ${g.heldAfter} of session:${g.session}'s ${g.messages} messages`);
  if (g.readBytes === 0) throw Error(`BLOCKED: ${why}: the refresh put ${g.put} messages and no read of the store the record was opened with was seen, so the bytes it read can't be counted`);
  if (g.readBytes <= g.addedBytes && g.put === g.addedMessages && g.putAgain === 0) return;
  throw Error(`${why}: the refresh read ${g.readBytes} bytes from the store, where the parts the pass added hold ${g.addedBytes} and the copy ${g.copyBytes}; `
    + `it put ${g.put} messages, where the added parts hold ${g.addedMessages} (${g.putAgain} of the ${g.heldBefore} rows the index held were dropped and put again)`);
}
export async function gainRefreshed(w: World, session: string, before: Copy, said: { added: number; total: number }, refresh: () => Promise<void>): Promise<Gain> {
  const copy = await copyOf(w, session);
  const added = await partsAdded(w, before, copy);
  const ledger = openLedger(w.ledger);
  try {
    const heldBefore = ledger.held(session);
    w.reads.clear();
    await refresh();
    const readBytes = w.reads.bytes();
    const heldAfter = ledger.held(session);
    const read = (await messagesOf(w, session)).length;
    if (read !== said.total) throw Error(`BLOCKED: the record reads ${read} messages from session:${session}'s copy, where the fixture wrote ${said.total}`);
    return { session, copyBytes: copy.bytes, addedBytes: added.bytes, addedMessages: said.added, messages: said.total, heldBefore: heldBefore.length, heldAfter: heldAfter.length, ...rowsPut(heldBefore, heldAfter), readBytes };
  } finally {
    ledger.close();
  }
}

export type Hit = { session: string; id: string };
export type Search = (word: string) => Promise<Hit[]>;
export const recordSearch = (w: World): Search => async (word) => w.record.findMessages([[foldText(word)]]);
export function readerSearch(w: World): { search: Search; close(): void } {
  const reader = openRecordReader({ path: w.ledger, evidence: w.store, readers: transcriptReaders });
  return { search: async (word) => reader.findMessages([[foldText(word)]]), close: () => reader.close() };
}
export const handles = (hits: readonly Hit[]): string[] => hits.map((h) => `session:${h.session}#${h.id}`);
const named = (hits: readonly Hit[]): string => (hits.length ? handles(hits).join(', ') : 'no hit');

export async function expectIndexIsTheCopys(search: Search, o: { session: string; messages: readonly Message[]; gone: readonly string[]; why: string }): Promise<void> {
  for (const [k, m] of o.messages.entries()) {
    const word = ownWord(m.text);
    const hits = await search(word);
    if (hits.length !== 1 || hits[0]!.session !== o.session || hits[0]!.id !== m.id) {
      throw Error(`${o.why}: the index first differs from the newest copy at message ${m.id} (session:${o.session}#${m.id}, ${k + 1} of ${o.messages.length}): a search for its own word "${word}" returned ${named(hits)}`);
    }
  }
  for (const word of o.gone) {
    const hits = await search(word);
    if (hits.length) throw Error(`${o.why}: a search for "${word}", which only the old copy held, returned ${named(hits)}: a hit names a message the new copy doesn't hold`);
  }
}

export async function expectFindsUnheld(search: Search, o: { session: string; held: number; messages: readonly Message[]; why: string }): Promise<void> {
  const total = o.messages.length;
  if (!(o.held > 0 && o.held < total)) throw Error(`${o.why}: no search could be made between two commits: the index held ${o.held} of the session's ${total} messages when the search was made`);
  const last = o.messages[total - 1]!;
  const word = ownWord(last.text);
  const hits = await search(word);
  if (!hits.some((h) => h.session === o.session && h.id === last.id) || hits.length !== 1) {
    throw Error(`${o.why}: with ${o.held} of ${total} messages indexed, a search for "${word}" missed message ${last.id} (session:${o.session}#${last.id}), the only message that holds it, which the index doesn't hold yet: it returned ${named(hits)}`);
  }
  const first = o.messages[0]!;
  const held = await search(ownWord(first.text));
  if (held.length !== 1 || held[0]!.id !== first.id) throw Error(`${o.why}: with ${o.held} of ${total} messages indexed, a search for "${ownWord(first.text)}" missed message ${first.id}, which the index holds: it returned ${named(held)}`);
}
