import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { expect } from 'vitest';
import { fixtures } from '../../../packages/contracts/src/index.ts';
import type { JsonValue } from '../../../packages/contracts/src/index.ts';
import { openRecord, ulid } from '../../../packages/record/src/index.ts';
import type { Connection, EventInput } from '../../../packages/record/src/index.ts';
import { recordVerdict, verdict } from '../../../packages/verdicts/src/index.ts';
import { check, claim, commitOf, run } from '../28/helpers.ts';
import {
  ALPHA, REPO, SESSIONS, arr, gridOf, num, obj, openedOf, setupOf, str, tmp, useShow, waitFor, withServe,
  type JsonObject, type Serve,
} from '../402/helpers.ts';

export { ALPHA, REPO, SESSIONS, tmp, useShow, waitFor, withServe, type JsonObject, type Serve };

export const ESC = '\u001b';
export const ST = `${ESC}\\`;
export const BEL = '\u0007';
export const TERMINAL = 'TS';
export const SURFACE = 'tests/acceptance/2615/README.md, The surface under test';

export const b64 = (text: string): string => Buffer.from(text, 'utf8').toString('base64');
export const report = (pairs: string, end: string = ST): string => `${ESC}]7501;${pairs}${end}`;
export const QUERY_ST = `${ESC}]7501;?${ST}`;
export const QUERY_BEL = `${ESC}]7501;?${BEL}`;
export const ANSWER_BODY = `${ESC}]7501;?:states=idle,working,done,blocked,error:kinds=permission,question,auth`;

export function shown(text: string): string {
  let s = '';
  for (const c of Buffer.from(text, 'latin1')) s += c >= 0x20 && c < 0x7f && c !== 0x5c ? String.fromCharCode(c) : `\\x${c.toString(16).padStart(2, '0')}`;
  return s;
}

export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}

export const fileText = (path: string): string => { try { return readFileSync(path, 'utf8'); } catch { return ''; } };

const STEPPER = `
const fs = require('node:fs');
const [log, cfgPath] = process.argv.slice(2);
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
function writeAll(buf) {
  let off = 0;
  while (off < buf.length) {
    try { off += fs.writeSync(1, buf, off); }
    catch (e) { if (e.code === 'EAGAIN') continue; throw e; }
  }
}
if (process.stdin.isTTY) process.stdin.setRawMode(true);
fs.writeFileSync(log, '');
let got = [];
process.stdin.on('data', (b) => { got.push(b); fs.appendFileSync(log, b); });
process.stdin.resume();
(async () => {
  for (let i = 0; i < cfg.steps.length; i++) {
    const step = cfg.steps[i];
    while (!fs.existsSync(log + '.go-' + i)) await pause(10);
    got = [];
    writeAll(Buffer.from(step.send, 'hex'));
    if (step.collect_ms) {
      await pause(step.collect_ms);
      fs.writeFileSync(log + '.got-' + i, Buffer.concat(got).toString('hex'));
    }
    writeAll(Buffer.from('\\r\\n<<step-' + i + '>>\\r\\n', 'latin1'));
    fs.writeFileSync(log + '.sent-' + i, '1');
    if (step.exit) process.exit(0);
  }
  setInterval(() => {}, 1000);
})();
`;

export interface Step { send: string; collect_ms?: number; exit?: boolean }

export interface Stepper { argv: string[]; env: Record<string, string>; cwd: string; log: string; steps: Step[] }

export function stepper(dir: string, steps: Step[]): Stepper {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, 'stepper.cjs');
  if (!existsSync(path)) writeFileSync(path, STEPPER);
  const log = join(dir, `in-${Math.random().toString(36).slice(2, 8)}.log`);
  writeFileSync(`${log}.config.json`, JSON.stringify({ steps: steps.map((s) => ({ ...s, send: Buffer.from(s.send, 'latin1').toString('hex') })) }));
  const env = { HOME: dir, PATH: '/usr/bin:/bin', TERM: 'xterm-256color', LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' };
  return { argv: [process.execPath, path, log, `${log}.config.json`], env, cwd: dir, log, steps };
}

export async function openSession(s: Serve, p: Stepper): Promise<void> {
  const o = openedOf(await s.call({ call: 'terminal_open', terminal: TERMINAL, session: ALPHA.id, cols: 120, rows: 36, program: { argv: p.argv, env: p.env, cwd: p.cwd } }, 120_000), 'alpha\'s terminal');
  for (const q of [o.host, o.program]) if (q) s.known.add(q.pid);
}

export async function screenText(s: Serve): Promise<string[]> {
  return gridOf(await s.ok({ call: 'cells', terminal: TERMINAL }, 'alpha\'s terminal grid'), 'alpha\'s terminal grid').text;
}

export async function runStep(s: Serve, p: Stepper, i: number): Promise<string> {
  writeFileSync(`${p.log}.go-${i}`, '1');
  const sent = await waitFor(() => fileText(`${p.log}.sent-${i}`), (t) => t !== '', 60_000);
  expect(sent, `the fixture program finished step ${i} (${shown(p.steps[i]!.send).slice(0, 120)}) within 60 s`).toBe('1');
  const marker = `<<step-${i}>>`;
  const rows = await waitFor(() => screenText(s), (t) => t.some((r) => r.includes(marker)), 30_000, 50);
  expect(rows.some((r) => r.includes(marker)), `the terminal applied step ${i} and the marker after it within 30 s; the screen: ${JSON.stringify(rows.filter((r) => r !== '').slice(-6))}`).toBe(true);
  return Buffer.from(fileText(`${p.log}.got-${i}`), 'hex').toString('latin1');
}

export interface StatusRecord { id: string; state: string; kind: string | null; app: string | null; msg: string | null; title: string | null }

export interface Records { records: StatusRecord[]; answered: number }

export async function statusRecords(s: Serve): Promise<Records> {
  const r = await s.call({ call: 'status_records', terminal: TERMINAL });
  expect(r['code'], `status_records on alpha's terminal is answered (${SURFACE}); got ${JSON.stringify(r).slice(0, 400)}`).toBeUndefined();
  const opt = (o: JsonObject, k: string): string | null => (o[k] === undefined || o[k] === null ? null : str(o[k], `a record's ${k}`));
  const records = arr(r['records'], 'status_records: records').map((v) => {
    const o = obj(v, 'a record');
    return { id: str(o['id'], 'a record\'s id'), state: str(o['state'], 'a record\'s state'), kind: opt(o, 'kind'), app: opt(o, 'app'), msg: opt(o, 'msg'), title: opt(o, 'title') };
  });
  records.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { records, answered: num(r['answered'], 'status_records: answered') };
}

export const recordsText = (rs: StatusRecord[]): string => JSON.stringify(rs.map((r) => ({ id: r.id, state: r.state, kind: r.kind, app: r.app, msg: r.msg, title: r.title })));

const hook: Connection = { writer: 'hook', actor: 'you', scope: 'you', session: ALPHA.id };
const data = (kind: string): Record<string, JsonValue> => (fixtures(`${kind}@1`)[0] as { data: Record<string, JsonValue> }).data;
const ev = (kind: string, at: number, seq?: string): EventInput => ({ v: 1, id: ulid(at), kind, ts: at, ...(seq ? { seq } : {}), data: data(kind) } as EventInput);
const subjectOf = (id: string): string => `session:${id.replace(/[^0-9A-Za-z]/g, '')}`;
const bigintless = (_: string, v: unknown): unknown => (typeof v === 'bigint' ? Number(v) : v);

export interface Before { status: string; verdicts: string; readings: string[]; lastPos: number }

export async function seedRecord(path: string, waitingWithVerdict: boolean): Promise<Before> {
  const t0 = Date.now() - 60_000;
  const r = await openRecord({ path, now: () => Date.now() });
  try {
    await r.append(hook, ev('session.start', t0));
    if (waitingWithVerdict) {
      await r.append(hook, { ...ev('permission.request', t0 + 10, `${BigInt(t0 + 10) * 1_000_000n}`), subject: subjectOf(ALPHA.id) } as EventInput);
      const unit = check('unit:billing-totals');
      const commit = commitOf('2615-status');
      await recordVerdict(r, verdict(claim({ commit, checks: [unit], runs: [run(unit, commit, 'passed')] })), t0 + 20);
    }
    const view = await r.session(ALPHA.id);
    return { status: String(view?.status), verdicts: JSON.stringify((await r.table('verdicts')).rows, bigintless), readings: view?.readings ?? [], lastPos: eventsAfter(path, 0).at(-1)?.log_pos ?? 0 };
  } finally {
    await r.close();
  }
}

export interface Ev { log_pos: number; kind: string; session_id: string | null; subject: string | null; data: string }

export function eventsAfter(path: string, after: number): Ev[] {
  const db = new Database(path, { readonly: true, fileMustExist: true });
  try { return db.prepare('SELECT log_pos, kind, session_id, subject, data FROM events WHERE log_pos > ? ORDER BY log_pos').all(after) as Ev[]; } finally { db.close(); }
}

export const aboutAlpha = (e: Ev): boolean => e.session_id === ALPHA.id || String(e.subject ?? '').replace(/[^0-9A-Za-z]/g, '') === subjectOf(ALPHA.id).replace(/[^0-9A-Za-z]/g, '');

export const readingEvents = (path: string, after: number): Ev[] => eventsAfter(path, after).filter((e) => e.kind === 'session.reading' && aboutAlpha(e));

export interface After { status: string; verdicts: string; readings: string[]; added: Ev[] }

export async function readRecord(path: string, before: Before): Promise<After> {
  const r = await openRecord({ path, now: () => Date.now() });
  try {
    await r.rebuild();
    const view = await r.session(ALPHA.id);
    const all = view?.readings ?? [];
    return { status: String(view?.status), verdicts: JSON.stringify((await r.table('verdicts')).rows, bigintless), readings: all.slice(before.readings.length), added: eventsAfter(path, before.lastPos) };
  } finally {
    await r.close();
  }
}

export function recordSetup(dir: string, path: string, planted?: string): JsonObject {
  return { ...setupOf({ evidence: dir, sessions: SESSIONS, ...(planted ? { planted } : {}) }), record: path };
}

export function newDir(name: string): { dir: string; db: string } {
  const dir = tmp(`2615-${name}`);
  mkdirSync(dir, { recursive: true });
  return { dir, db: join(dir, 'record.db') };
}
