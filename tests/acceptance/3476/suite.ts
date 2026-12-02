import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { openRecord, ulid, type Connection } from '../../../packages/record/src/index.ts';
import { AGENT_WORD, CHANGED_WORD, COMMON_WORD, dropIndex, ERR, FILE, find, idOf, QUERIES, WHOSE_WORD, type World } from '../1515/helpers.ts';

export const BASE = '91f756592ce521baf526015ce5dd0047ba37b5bd';
export const GOLDEN = fileURLToPath(new URL('./fixtures/base-hits.json', import.meta.url));
export const GROWN = idOf('E1');
export const GAINED = [
  { id: 'mgain1', from: 'you', text: `The ${COMMON_WORD} check failed again with ${ERR} after the retryWithBackoffJitter change.` },
  { id: 'mgain2', from: 'agent', text: 'Η ανασύνδεση απέτυχε ξανά, so 重试 once more.' },
  { id: 'mgain3', from: 'agent', text: `The ${AGENT_WORD} worker, the ${WHOSE_WORD} notes and the ${CHANGED_WORD} patch all name it.` },
] as const;
export const gained = (id: (typeof GAINED)[number]['id']): string => `session:${GROWN}#${id}`;

export const SEARCHES: readonly { repo: 'a' | 'b'; query: string }[] = [
  { repo: 'a', query: ERR }, { repo: 'b', query: ERR }, { repo: 'a', query: AGENT_WORD }, { repo: 'a', query: CHANGED_WORD }, { repo: 'a', query: WHOSE_WORD }, { repo: 'a', query: COMMON_WORD },
];
export const FINDS: readonly (readonly string[])[] = [[ERR], ['--file', FILE], [QUERIES.part], [QUERIES.greek], [QUERIES.chinese], [COMMON_WORD]];
export const searchKey = (s: { repo: string; query: string }): string => `deep_search from repo ${s.repo.toUpperCase()}: ${s.query}`;
export const findKey = (args: readonly string[]): string => `deep find ${args.join(' ')}`;

export type Hits = Record<string, [string, unknown][]>;
export async function hitsOfEveryQuery(w: World): Promise<Hits> {
  const out: Hits = {};
  for (const s of SEARCHES) out[searchKey(s)] = (await (await w.codex(s.repo)).past(s.query)).hits.map((h): [string, unknown] => [String(h.source), h.quote]);
  for (const args of FINDS) out[findKey(args)] = (await find(w, args)).hits.map((h): [string, unknown] => [String(h.handle), h.context]);
  return out;
}
export const handlesIn = (hits: Hits): Record<string, string[]> => Object.fromEntries(Object.entries(hits).map(([key, list]) => [key, list.map(([handle]) => handle)]));

export async function until(what: () => string, probe: () => boolean | Promise<boolean>, ms = 300_000): Promise<void> {
  const deadline = Date.now() + ms;
  for (;;) {
    if (await probe()) return;
    if (Date.now() > deadline) throw Error(`in ${ms / 1000} s ${what()}`);
    await new Promise((resolve) => { setTimeout(resolve, 500); });
  }
}
export function indexHolds(w: World): { grown: number; sessions: number } {
  const db = new Database(join(w.root, 'ledger.db'), { readonly: true });
  try {
    return {
      grown: db.prepare('SELECT count(*) FROM archive_messages WHERE session = ?').pluck().get(GROWN) as number,
      sessions: db.prepare('SELECT count(*) FROM archive_sessions').pluck().get() as number,
    };
  } catch (error) {
    if (/no such table/.test((error as Error).message)) return { grown: 0, sessions: 0 };
    throw error;
  } finally {
    db.close();
  }
}

async function growOneSessionWhileNoHubRuns(w: World): Promise<void> {
  const session = w.sessions.find((s) => s.id === GROWN);
  if (!session || session.agent !== 'claude-code') throw Error(`BLOCKED: #1515's fixture has no Claude Code session ${GROWN}`);
  const ledger = join(w.root, 'ledger.db');
  const db = new Database(ledger, { readonly: true });
  const first = db.prepare('SELECT transcript FROM sessions WHERE id = ?').pluck().get(GROWN) as string | undefined;
  db.close();
  if (!first) throw Error(`BLOCKED: session ${GROWN} has no archived copy`);
  const now = Date.now();
  const store = await openEvidenceStore({ root: join(w.root, 'evidence'), now: () => now });
  const record = await openRecord({ path: ledger, now: () => now, evidence: store });
  try {
    const worktree = w.repos[session.repo].dir;
    const lines = GAINED.map((m, k) => {
      const base = { uuid: m.id, sessionId: GROWN, cwd: worktree, timestamp: new Date(session.at + (session.msgs.length + k + 1) * 15_000).toISOString() };
      return m.from === 'you' ? { type: 'user', ...base, message: { role: 'user', content: m.text } } : { type: 'assistant', ...base, message: { role: 'assistant', content: [{ type: 'text', text: m.text }] } };
    });
    const bytes = new Uint8Array(Buffer.from(lines.map((l) => `${JSON.stringify(l)}\n`).join(''), 'utf8'));
    const writer = store.connect({ role: 'deepbuild', via: 'capture' });
    const common = { kind: 'transcript-copy', source: 'archive:claude-code', redaction: 'complete' as const, license: { name: 'own', allows: [] } };
    const part = await writer.put({ bytes, ...common });
    if (part.status !== 'stored') throw Error(`BLOCKED: the evidence store didn't keep the part session ${GROWN} gained: ${JSON.stringify(part)}`);
    const parts = [first, part.evidence.sha256];
    const joined = await writer.put({ parts, ...common });
    if (joined.status !== 'stored') throw Error(`BLOCKED: the evidence store didn't join the parts of session ${GROWN}: ${JSON.stringify(joined)}`);
    const source = Buffer.concat([await store.read(first), bytes]);
    const core: Connection = { writer: 'core', actor: 'you', scope: 'you', session: GROWN, project: w.projects[session.repo], agent: session.agent };
    await record.append(core, {
      v: 4, id: ulid(now), kind: 'transcript.archived', ts: now, evidence: parts,
      data: { session: `session:${GROWN}`, evidence: joined.evidence.sha256, parts, source: { size: source.length, sha256: createHash('sha256').update(source).digest('hex'), stamp: '1:2:4096:1000000000:1000000000', ended: true, continuable: true } },
    });
  } finally {
    await record.close();
  }
}

export interface TwoSteps { firstRows: number; rows: number; sessions: number; hits: Hits }
export async function oneSessionIndexedInTwoSteps(w: World): Promise<TwoSteps> {
  await until(() => `the hub never indexed the fixture's ${w.sessions.length} sessions: the index holds ${indexHolds(w).sessions}`, () => indexHolds(w).sessions >= w.sessions.length);
  const firstRows = indexHolds(w).grown;
  if (firstRows <= 0) throw Error(`BLOCKED: the index holds no row of session ${GROWN} after its first step`);
  await w.restart(() => growOneSessionWhileNoHubRuns(w));
  const rows = firstRows + GAINED.length;
  await until(() => `after session ${GROWN} gained ${GAINED.length} messages, the index never held its ${rows}: it holds ${indexHolds(w).grown}`, () => indexHolds(w).grown === rows);
  return { firstRows, rows, sessions: indexHolds(w).sessions, hits: await hitsOfEveryQuery(w) };
}
export async function indexDeletedAndBuiltAgain(w: World, two: TwoSteps): Promise<Hits> {
  let dropped: string[] = [];
  await w.restart(() => { dropped = dropIndex(w.root); });
  if (!dropped.length) throw Error('BLOCKED: ledger.db held no archive_* table to delete');
  await until(() => `after the index was deleted, the hub never built it again: it holds ${JSON.stringify(indexHolds(w))}, where it held ${two.sessions} sessions and ${two.rows} rows of session ${GROWN}`, () => {
    const now = indexHolds(w);
    return now.sessions >= two.sessions && now.grown === two.rows;
  }, 900_000);
  return hitsOfEveryQuery(w);
}
