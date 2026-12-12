import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO, isObject, ulidAt, type JsonObject } from './hub.ts';

export const READINGS = 200_000;
export const ASKS = 5_000;
export const READING_NAMES = 2_000;
export const CLAIMS = 10;
export const RUNS_PER_CLAIM = 5;
const BATCH = 5_000;
const DAY = 86_400_000;
const COMMIT = '1868'.padEnd(40, '0');

interface Connection { writer: string; actor: string; scope: string; session?: string; agent?: string }
interface EventInput { v: number; id: string; kind: string; subject?: string; ts: number; data: JsonObject }
interface RecordStore { append(connection: Connection, event: EventInput): Promise<unknown>; close(): Promise<void> }
type Made = [Connection, EventInput];

const core: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

async function openAt(root: string): Promise<RecordStore> {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const record = (await import(pathToFileURL(join(REPO, 'packages', 'record', 'dist', 'index.js')).href)) as { openRecord(options: { path: string; now: () => number }): Promise<RecordStore> };
  return record.openRecord({ path: join(root, 'ledger.db'), now: () => Date.now() });
}

async function appendAll(record: RecordStore, count: number, make: (i: number) => Made): Promise<void> {
  for (let from = 0; from < count; from += BATCH) {
    const batch: Promise<unknown>[] = [];
    for (let i = from; i < Math.min(count, from + BATCH); i++) {
      const [connection, event] = make(i);
      batch.push(record.append(connection, event));
    }
    await Promise.all(batch);
  }
}

async function tasteAsk(): Promise<JsonObject> {
  const asks = (await import(pathToFileURL(join(REPO, 'packages', 'asks', 'dist', 'index.js')).href)) as { askSources(): { kind: string; fixture: JsonObject }[] };
  const ask = asks.askSources().find((row) => row.kind === 'taste')?.fixture['ask'];
  if (!isObject(ask)) throw Error('BLOCKED: ask.sources has no taste row with a fixture ask to seed the record\'s asks from');
  return ask;
}

export async function seedCanvas(root: string): Promise<void> {
  const taste = await tasteAsk();
  const record = await openAt(root);
  const at = Date.now() - DAY;
  try {
    await appendAll(record, READINGS, (i) => [core, {
      v: 1, id: ulidAt(at + i), kind: 'reading.recorded', ts: at + i,
      data: { reading: `reading:seed${i % READING_NAMES}`, value: i, unit: 'count', as_of: at + i, source: 'seed', n: 1, outside: false },
    }]);
    const deadline = Date.now() + 30 * DAY;
    await appendAll(record, ASKS, (n) => [core, {
      v: 6, id: ulidAt(at + READINGS + n), kind: 'ask.created', ts: at + READINGS + n,
      data: { ...taste, question: `Which look for item ${n}?`, key: sha256(`1868 ask ${n}`), deadline },
    }]);
  } finally {
    await record.close();
  }
}

const runHandle = (n: number): string => `run:R1868${String(n).padStart(21, '0')}`;

export async function seedStatus(root: string, session: string, other: string, runEvents: number): Promise<void> {
  const own = CLAIMS * RUNS_PER_CLAIM * 2;
  const fillerRuns = (runEvents - own) / 2;
  if (!Number.isInteger(fillerRuns / CLAIMS) || fillerRuns < 0) throw Error(`BLOCKED: ${runEvents} run events don't split into the session's ${own} and ${CLAIMS} other claims' runs`);
  const record = await openAt(root);
  let at = Date.now() - DAY;
  const of = (s: string): Connection => ({ ...core, session: s, agent: 'claude-code' });
  try {
    const claims: { id: string; session: string }[] = [];
    for (const s of [other, session]) {
      for (let c = 0; c < CLAIMS; c++) {
        const id = ulidAt(++at);
        claims.push({ id, session: s });
        await record.append(of(s), { v: 2, id, kind: 'claim.made', ts: at, data: { task_ref: `task:${id}`, attempt: 1, commit: COMMIT, scope: 'session', predictions: [] } });
      }
    }
    const runEvent = (n: number, claim: { id: string; session: string }, finished: boolean): Made => {
      const run = runHandle(n);
      const ts = ++at;
      return [of(claim.session), finished
        ? { v: 1, id: ulidAt(ts), kind: 'run.finished', subject: run, ts, data: { run, outcome: 'passed', tests_run: 1, passed: 1, runs: 1, evidence: [], check: 'tests', assertion: null, expected: null, actual: null, step: null, points_to: null, findings: [], environment: 'test' } }
        : { v: 1, id: ulidAt(ts), kind: 'run.started', subject: run, ts, data: { run, check: 'tests', claim: `claim:${claim.id}`, commit: COMMIT } }];
    };
    const others = claims.filter((c) => c.session === other);
    const mine = claims.filter((c) => c.session === session);
    await appendAll(record, fillerRuns * 2, (i) => runEvent(Math.floor(i / 2), others[Math.floor(i / 2) % CLAIMS]!, i % 2 === 1));
    await appendAll(record, own, (i) => runEvent(fillerRuns + Math.floor(i / 2), mine[Math.floor(Math.floor(i / 2) / RUNS_PER_CLAIM)]!, i % 2 === 1));
    for (const claim of claims) {
      const id = ulidAt(++at);
      await record.append(of(claim.session), {
        v: 1, id, kind: 'verdict.made', ts: at, subject: `claim:${claim.id}`,
        data: {
          outcome: 'PASS', verdict: `verdict:${id}`, claim: `claim:${claim.id}`, reasons: [], requirements: [], smallest: null, points_to: null, commit: COMMIT,
          key: { commit: COMMIT, doc_revisions: [], check_digests: [], state_digests: [], environment: 'test', tools: [] },
        },
      });
    }
  } finally {
    await record.close();
  }
}
