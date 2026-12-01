import { chmodSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { askSources } from '../../../packages/asks/src/index.ts';
import type { Connection } from '../../../packages/record/src/index.ts';
import type { Session } from '../63/corpus.ts';
import { DAY, deep, letters, sha256, ulid, type Planted, type Ran, type SliceJson } from '../63/helpers.ts';
import { CORE, dataOf, type World } from '../63/world.ts';

export interface Link { handle: string; kind: string; line: string }
export interface LinkedSlice extends SliceJson { links?: Link[]; links_left_out?: number; links_next?: string }
export type Read = (handle: string, cursor?: string) => Ran;

export const deepRead = (root: string): Read => (handle, cursor) => deep(['read', handle, '--slice', ...(cursor === undefined ? [] : [cursor]), '--json', '--root', root]);

const YOU = { actor: 'you', scope: 'you' };
const CARD: Connection = { writer: 'app', ...YOU };
const CHOICE = 'deep_ask.choice';
const agentIn = (s: Session): Connection => ({ writer: `mcp:${letters(s.id)}`, ...YOU, session: letters(s.id), project: s.project, agent: 'claude-code' });
const coreIn = (s: Session): Connection => ({ ...CORE, session: letters(s.id), project: s.project, agent: 'claude-code' });
const bare = (handle: string): string => handle.slice(handle.indexOf(':') + 1);

export async function raiseChoice(w: World, s: Session, question: string): Promise<string> {
  const example = askSources().find((row) => row.source === CHOICE)?.fixture.ask;
  if (!example || typeof example !== 'object' || Array.isArray(example)) throw Error(`BLOCKED: ask.sources has no row ${CHOICE}`);
  return w.asks.raise(agentIn(s), CHOICE, { ...example, question, key: sha256(question), deadline: w.clock.now() + DAY, pinned_to: { kind: 'evidence', ref: sha256(question) } });
}

async function decisionSavedFrom(w: World, ask: string): Promise<string> {
  const saved = (await w.record.raw('SELECT id FROM decisions WHERE ask_id = ?', [bare(ask)])) as { id: string }[];
  if (saved.length !== 1) throw Error(`BLOCKED: the record holds ${saved.length} decisions saved from ${ask}, not one`);
  return `decision:${saved[0]!.id}`;
}

export async function answerWithOption(w: World, ask: string, option: string): Promise<string> {
  await w.asks.answer(CARD, ask, { option });
  return decisionSavedFrom(w, ask);
}

export async function confirmWiderMatch(w: World, ask: string, narrower: string): Promise<string> {
  await w.asks.widen(CARD, ask, narrower);
  const decision = await decisionSavedFrom(w, ask);
  const applied = (await w.events(['decision.applied'])).filter((event) => dataOf(event).ask === ask).map((event) => String(dataOf(event).decision));
  if (applied.length !== 1 || applied[0] !== decision) throw Error(`BLOCKED: the record applies ${applied.join(', ') || 'no decision'} to ${ask}, not ${decision} alone, which its wider match saved from it`);
  return decision;
}

export const answerInWords = (w: World, ask: string, words: string): Promise<void> => w.asks.answer(CARD, ask, { words });

export async function judgedRun(w: World, s: Session, check: string): Promise<{ run: string; evidence: string }> {
  const at = w.clock.now();
  const claim = ulid(at);
  const commit = sha256(`${s.id} ${check}`).slice(0, 40);
  await w.record.append(coreIn(s), { v: 2, id: claim, kind: 'claim.made', ts: at, data: { task_ref: `${s.handle}#m1`, attempt: 1, commit, scope: 'session', predictions: [] } });
  const evidence = await w.record.keep(coreIn(s), { bytes: new Uint8Array(Buffer.from(`${check} for q${s.seed}: 12 tests ran, 12 passed\n`, 'utf8')), kind: 'file', source: check });
  const run = `run:${ulid(at)}`;
  await w.record.append(CORE, { v: 1, id: ulid(at), kind: 'run.started', ts: at, subject: run, data: { run, check, claim: `claim:${claim}`, commit } });
  await w.record.append(CORE, {
    v: 1, id: ulid(at), kind: 'run.finished', ts: at, subject: run,
    data: { run, outcome: 'passed', tests_run: 12, passed: 12, runs: 1, evidence: [bare(evidence)], check, assertion: null, expected: null, actual: null, step: null, points_to: null, findings: [], environment: 'darwin-arm64' },
  });
  return { run, evidence };
}

export async function countOf(w: World, sql: string, params: readonly string[]): Promise<number> {
  const [row] = (await w.record.raw(sql, [...params])) as { n: number | bigint }[];
  return Number(row?.n ?? 0);
}

const FOLLOWER = fileURLToPath(new URL('./fixtures/fake-follower.pl', import.meta.url));
export function installFollower(w: World, planted: readonly Planted[]): void {
  const text = readFileSync(FOLLOWER, 'utf8').replace('__VERSION__', '2.1.304').replace('__PLANTED__', Buffer.from(JSON.stringify(planted), 'utf8').toString('base64'));
  const path = join(w.fakeDir, 'claude');
  writeFileSync(`${path}.new`, text, { mode: 0o755 });
  chmodSync(`${path}.new`, 0o755);
  renameSync(`${path}.new`, path);
}
