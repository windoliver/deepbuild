import { spawnSync } from 'node:child_process';
import { accessSync, constants, copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect } from 'vitest';
import { CODE, KIND, LISTS, brief, fixOf, isObject, type JsonObject, type JsonValue, type Lists, type Reading } from './judges.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const SHOW = 'deep-show';
export const TIMEOUT = 1_800_000;

export const ASSUMED = {
  row: { lists: LISTS, issues: 'issues', reasons: ['blocked', 'issues'], timing: ['timing', 'check_ms'] },
  issue: { code: CODE, ids: 'ids', path: 'path', fix: ['fix_ops', 'fix'] },
  editedByWorkingAgent: { by: 'agent' },
} as const;

export function none(failures: readonly string[], what: string): void {
  const listed = failures.length > 12 ? [...failures.slice(0, 12), `… and ${failures.length - 12} more`] : failures;
  expect(listed, `${what}:\n  ${listed.join('\n  ')}`).toEqual([]);
}
export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}

const supplied = process.env['DEEP_BIN_DIR'];
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const SHOW_BIN = join(supplied === undefined ? join(TARGET, 'debug') : resolve(supplied), SHOW);
export function showBin(): string {
  try {
    accessSync(SHOW_BIN, constants.X_OK);
  } catch {
    blocked(`${supplied === undefined ? relative(REPO, SHOW_BIN) : `DEEP_BIN_DIR's ${SHOW}`} is missing or not executable: build it first, with \`cargo build --locked --bin ${SHOW}\``);
  }
  return SHOW_BIN;
}

export function useFolders(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-3224-')); made.push(d); return d; };
}

function answers(bin: string, mode: 'run' | 'canvas', lines: readonly JsonObject[]): JsonObject[] {
  const input = `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`;
  const r = spawnSync(bin, [mode], { cwd: REPO, input, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL' });
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (r.error && !timedOut) throw Error(`${SHOW} ${mode}: ${r.error.message}`);
  expect(timedOut, `${SHOW} ${mode} finished within its timeout`).toBe(false);
  expect(r.status, `${SHOW} ${mode} exits 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const out = (r.stdout ?? '').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as JsonValue);
  expect(out.length, `${SHOW} ${mode}: one output line per input line`).toBe(lines.length);
  for (const o of out) expect(isObject(o) && o['ok'] === true, `${SHOW} ${mode} took the line: ${brief(o, 3000)}`).toBe(true);
  return out as JsonObject[];
}

export function run(bin: string, scenario: JsonObject): JsonObject[] {
  const [out] = answers(bin, 'run', [scenario]);
  const replies = out!['replies'];
  const calls = scenario['calls'];
  expect(Array.isArray(replies) && Array.isArray(calls) && replies.length === calls.length && replies.every(isObject), `${SHOW} run: one reply per call: ${brief(replies, 600)}`).toBe(true);
  return replies as JsonObject[];
}

export interface Played { reply: JsonObject; presented: JsonObject | null }
export function canvas(bin: string, world: JsonObject, calls: readonly JsonObject[]): Played[] {
  const [, ...out] = answers(bin, 'canvas', [{ world }, ...calls.map((call) => ({ call }))]);
  return out.map((o) => {
    expect(isObject(o['reply']), `${SHOW} canvas answers a call with its reply: ${brief(o, 1500)}`).toBe(true);
    return { reply: o['reply'] as JsonObject, presented: isObject(o['presented']) ? o['presented'] : null };
  });
}

const ALPHA = { id: 'sess-alpha', thread: 'thread-alpha', name: 'alpha: the house', process: { pid: 4100, start: 1_000 } } as const;
const SESSIONS: JsonObject = { [ALPHA.id]: { thread: ALPHA.thread, name: ALPHA.name, process: { ...ALPHA.process } } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
const PANELS: JsonObject = { main: { rect: [0, 0, 1280, 720] } };
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const docId = (n: number): string => ulid('01JB3224D', n);
export const claimId = (n: number): string => `claim:${ulid('01JB3224C', n)}`;
export const reqId = (n: number): string => `req:${ulid('01JB3224Q', n)}`;
export const patchId = (n: number): string => ulid('01JB3224P', n);

export type Created = 'allow' | 'refuse';
export interface Bound { since: string; within: readonly string[]; created: Created }
export const changesCheck = (b: Bound): JsonObject => ({ kind: KIND, since: b.since, within: [...b.within], created: b.created });
export const editedByWorkingAgent = (check: JsonObject): JsonObject => ({ ...check, ...ASSUMED.editedByWorkingAgent });

export interface Requirement { id: string; check: JsonObject }
export const claimOf = (doc: string, requirements: readonly Requirement[]): JsonObject =>
  ({ session: ALPHA.id, deliverables: [doc], requirements: requirements.map((r) => ({ id: r.id, check: r.check })) });

export function scenarioOf(evidence: string, doc: string, claims: JsonObject, calls: JsonObject[]): JsonObject {
  return { evidence, sessions: SESSIONS, processes: PROCESSES, panels: PANELS, docs: { [doc]: { panel: 'main' } }, claims, calls };
}
export const worldOf = (evidence: string, doc: string, claims: JsonObject, recorded: readonly JsonObject[]): JsonObject =>
  ({ evidence, record: {}, sessions: SESSIONS, panels: PANELS, docs: { [doc]: { panel: 'main', recorded: [...recorded] } }, claims });

export const show = (doc: string, document: JsonObject, removes: readonly string[] = []): JsonObject =>
  ({ call: 'deep_show', session: ALPHA.id, doc, document, ...(removes.length ? { removes: [...removes] } : {}), include: ['issues'] });
export const patch = (doc: string, id: string, base: number, ops: readonly JsonObject[]): JsonObject =>
  ({ call: 'deep_show', session: ALPHA.id, doc, patch: { patch: id, doc, base, reason: 'the fix the check names', ops: [...ops] } });
export const query = (doc: string, paths: readonly string[], at: readonly string[]): JsonObject =>
  ({ call: 'deep_query', session: ALPHA.id, doc, paths: [...paths], at: [...at] });
export const revisions = (doc: string): JsonObject => ({ call: 'revisions', doc });
export const verdict = (claim: string): JsonObject => ({ call: 'verdict', claim });

const rows = (o: JsonObject, k: string): JsonObject[] => (Array.isArray(o[k]) ? (o[k] as JsonValue[]).filter(isObject) : []);
const strings = (v: JsonValue | undefined): string[] | null => (Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : null);

export function presented(reply: JsonObject, what: string): Lists {
  expect(rows(reply, 'issues').filter((i) => i['severity'] === 'error').map((i) => brief(i, 600)), `${what}: no error issue`).toEqual([]);
  expect([...rows(reply, 'notices'), ...rows(reply, 'issues')].filter((n) => n['code'] === 'unknown_kind').map((n) => brief(n, 600)), `${what}: no item skipped as a kind the build doesn't know`).toEqual([]);
  expect(reply['outcome'], `${what} is presented: ${brief(reply, 3000)}`).toBe('presented');
  const [changed, created, removed, unchanged] = LISTS.map((k) => strings(reply[k]));
  expect(changed && created && removed && unchanged, `${what}: deep_show's reply lists the IDs changed, created, removed and unchanged: ${brief(reply, 600)}`).toBeTruthy();
  return { changed: changed!, created: created!, removed: removed!, unchanged: unchanged! };
}
export function revOf(reply: JsonObject, what: string): number {
  expect(typeof reply['rev'], `${what} names its revision: ${brief(reply, 600)}`).toBe('number');
  return reply['rev'] as number;
}
export function applied(reply: JsonObject, what: string): number {
  expect(reply['outcome'], `${what} is applied: ${brief(reply, 3000)}`).toBe('applied');
  expect(typeof reply['rev'], `${what} names the revision it made: ${brief(reply, 600)}`).toBe('number');
  return reply['rev'] as number;
}

export interface Revision { rev: number; hash: string }
const SHA256 = /^[0-9a-f]{64}$/;
export function currentOf(reply: JsonObject, what: string): Revision {
  const row = rows(reply, 'revisions').find((r) => r['state'] === 'current');
  expect(row && typeof row['rev'] === 'number' && typeof row['hash'] === 'string' && SHA256.test(row['hash']), `${what}: the document's revisions hold a current one, with its hash: ${brief(reply, 1500)}`).toBeTruthy();
  return { rev: row!['rev'] as number, hash: row!['hash'] as string };
}
export function hashAt(reply: JsonObject, rev: number, what: string): string {
  const row = rows(reply, 'revisions').find((r) => r['rev'] === rev);
  expect(row && typeof row['hash'] === 'string' && SHA256.test(row['hash']), `${what}: revision ${rev} is listed with its hash: ${brief(reply, 1500)}`).toBeTruthy();
  return row!['hash'] as string;
}

export function sinceOf(bin: string, evidence: string, doc: string, document: JsonObject, what: string): string {
  const [shown, listed] = run(bin, scenarioOf(evidence, doc, {}, [show(doc, document), revisions(doc)]));
  presented(shown!, what);
  return currentOf(listed!, what).hash;
}

export function recordedOf(p: Played, what: string): JsonObject {
  const w = p.presented?.['writer'];
  const ok = p.presented !== null && typeof p.presented['rev'] === 'number' && typeof p.presented['hash'] === 'string' && SHA256.test(p.presented['hash']) && isObject(w);
  expect(ok, `${what}: the canvas side says which revision it presented, as the hub records it: ${brief(p.presented, 800)}`).toBe(true);
  const writer = w as JsonObject;
  return { rev: p.presented!['rev']!, writer: `${String(writer['kind'])}:${String(writer['id'])}`, patch: p.presented!['patch'] ?? null, hash: p.presented!['hash']! };
}
export const storedAt = (evidence: string, hash: string): string => join(evidence, hash.slice(0, 2), hash.slice(2));

function fixOps(issue: JsonObject): JsonObject[] | null {
  const pick = (v: JsonValue | undefined): JsonValue[] | null => (Array.isArray(v) ? v : isObject(v) && Array.isArray(v['ops']) ? v['ops'] : null);
  const ops = ASSUMED.issue.fix.map((k) => pick(issue[k])).find((v) => v !== null) ?? null;
  return ops !== null && ops.length > 0 && ops.every(isObject) ? (ops as JsonObject[]) : null;
}
export function readingOf(judged: JsonObject, req: string): Reading | null {
  const raw = rows(judged, 'requirements').find((r) => r['id'] === req);
  if (!raw) return null;
  const [changed, created, removed, unchanged] = ASSUMED.row.lists.map((k) => strings(raw[k]));
  const issues = rows(raw, ASSUMED.row.issues);
  const timing = raw[ASSUMED.row.timing[0]];
  const ms = isObject(timing) ? timing[ASSUMED.row.timing[1]] : undefined;
  return {
    result: String(raw['result']), raw,
    lists: changed && created && removed && unchanged ? { changed, created, removed, unchanged } : null,
    outside: issues.filter((i) => i['code'] === ASSUMED.issue.code).map((i) => ({
      ids: strings(i[ASSUMED.issue.ids]) ?? [], path: typeof i[ASSUMED.issue.path] === 'string' ? (i[ASSUMED.issue.path] as string) : null, fix: fixOps(i), raw: i,
    })),
    reasons: ASSUMED.row.reasons.flatMap((k) => rows(raw, k)),
    checkMs: typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 ? ms : null,
  };
}

export function namedFix(r: Reading | null, id: string, what: string): JsonObject[] {
  const found = fixOf(r, id, what);
  return typeof found === 'string' ? expect.fail(found) : found;
}

export function valuesOf(reply: JsonObject, path: string, times: number, what: string): number[][] {
  const values = reply['values'];
  const at = isObject(values) ? values[path] : undefined;
  const ok = Array.isArray(at) && at.length === times && at.every((v) => Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isFinite(x)));
  expect(ok, `${what}: ${path} reads a vector at each of the ${times} times, got ${brief(at ?? reply, 800)}`).toBe(true);
  return at as number[][];
}

export const load = (): number => loadavg()[0]!;
export async function judgeLimit(limit: number, runs: number[], loads: { start: number; end: number }[]): Promise<JsonObject> {
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as { fingerprint: () => JsonObject; judgeLimit: (o: unknown) => JsonObject };
  return bench.judgeLimit({ limit, runs, fingerprint: bench.fingerprint(), loads });
}

const RELEASE_BUILD = ['build', '--locked', '--release', '--bin', SHOW];
export function releaseBin(dir: string): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0' };
  const r = spawnSync('cargo', RELEASE_BUILD, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (r.error) blocked(`cargo could not run, so no release ${SHOW} can be timed: ${r.error.message}`);
  const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l));
  expect(r.status, `cargo ${RELEASE_BUILD.join(' ')} builds:\n${lines.join('\n').slice(-4000)}`).toBe(0);
  const bin = join(dir, `${SHOW}-release`);
  copyFileSync(join(TARGET, 'release', SHOW), bin);
  return bin;
}
