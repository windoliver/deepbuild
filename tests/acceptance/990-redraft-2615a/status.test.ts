import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { letters, openRecord, openRecordReader, ulid } from '../../../packages/record/src/index.ts';
import { ALPHA, openCall, openedOf, readText, setup, shown, tmp, useShow, waitFor, withServe, type Serve } from '../990/helpers.ts';

const SESSION = ALPHA.id;
const TERMINAL = 'T1';
const COMMIT = '990a'.padEnd(40, '0');
const ESC = '\u001b';
const ST = `${ESC}\\`;
const BEL = '\u0007';
const QUERY = `${ESC}]7501;?${ST}`;
const ANSWER = `${ESC}]7501;?:states=idle,working,done,blocked,error:kinds=permission,question,auth${ST}`;
const WHY = 'waiting on your review';

interface Report { label: string; bytes: string; words: RegExp[] }
const REPORTS: Report[] = [
  { label: 'working', bytes: `${ESC}]7501;state=working${ST}`, words: [/\bworking\b/] },
  { label: 'blocked', bytes: `${ESC}]7501;state=blocked:kind=permission:msg=${Buffer.from(WHY, 'utf8').toString('base64')}${ST}`, words: [/\bblocked\b/, /\bpermission\b/, /waiting on your review/] },
  { label: 'done', bytes: `${ESC}]7501;state=done${BEL}`, words: [/\bdone\b/] },
];
const nameOf = (r: Report): string => `the ${r.label} reading (${shown(r.bytes)})`;
const isReading = (r: Report, text: string): boolean => r.words.every((w) => w.test(text));

const PROGRAM = [
  "const fs = require('node:fs');",
  'const [log, cfgPath] = process.argv.slice(2);',
  "const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));",
  'const pause = (ms) => new Promise((r) => setTimeout(r, ms));',
  'if (process.stdin.isTTY) process.stdin.setRawMode(true);',
  "fs.writeFileSync(log, '');",
  'let all = Buffer.alloc(0);',
  "process.stdin.on('data', (b) => { all = Buffer.concat([all, b]); fs.appendFileSync(log, b); });",
  'process.stdin.resume();',
  "const send = (s) => { const b = Buffer.from(s, 'latin1'); let o = 0; while (o < b.length) { try { o += fs.writeSync(1, b, o); } catch (e) { if (e.code !== 'EAGAIN') throw e; } } };",
  '(async () => {',
  '  send(cfg.query);',
  '  const until = Date.now() + 2000;',
  "  while (Date.now() < until && all.length < cfg.answer_bytes) await pause(10);",
  "  fs.writeFileSync(log + '.answered', String(all.length));",
  '  for (let i = 0; i < cfg.reports.length; i++) {',
  "    while (!fs.existsSync(log + '.go' + i)) await pause(20);",
  '    send(cfg.reports[i]);',
  "    fs.writeFileSync(log + '.sent' + i, '1');",
  '  }',
  '  setInterval(() => {}, 1000);',
  '})();',
  '',
].join('\n');

const of = { writer: 'core', actor: 'you', scope: 'you', session: SESSION, agent: 'claude-code' };

async function seed(path: string): Promise<void> {
  const record = await openRecord({ path, now: Date.now });
  try {
    let at = Date.now() - 60_000;
    await record.append(of, { v: 2, id: ulid(++at), kind: 'session.attention', ts: at, subject: `session:${letters(SESSION)}`, data: { state: 'waiting' } });
    const claim = ulid(++at);
    await record.append(of, { v: 2, id: claim, kind: 'claim.made', ts: at, data: { task_ref: `task:${claim}`, attempt: 1, commit: COMMIT, scope: 'session', predictions: [] } });
    const verdict = ulid(++at);
    await record.append(of, {
      v: 1, id: verdict, kind: 'verdict.made', ts: at, subject: `claim:${claim}`,
      data: {
        outcome: 'PASS', verdict: `verdict:${verdict}`, claim: `claim:${claim}`, reasons: [], requirements: [], smallest: null, points_to: null, commit: COMMIT,
        key: { commit: COMMIT, doc_revisions: [], check_digests: [], state_digests: [], environment: 'test', tools: [] },
      },
    });
  } finally {
    await record.close();
  }
}

interface Row { status: string | null; readings: string[]; verdict: string }
let copies = 0;
async function rowOf(path: string, dir: string): Promise<Row> {
  const copy = join(dir, `copy-${++copies}.sqlite`);
  const reader = openRecordReader({ path });
  try { await reader.backup(copy); } finally { reader.close(); }
  const record = await openRecord({ path: copy, now: Date.now });
  try {
    await record.rebuild();
    const view = await record.session(SESSION);
    const claims = await record.raw('SELECT id, state, verdict_id FROM claims WHERE session_id = ? ORDER BY id', [SESSION]);
    const verdicts = await record.raw('SELECT id, handle, outcome, stale FROM verdicts WHERE claim_id IN (SELECT id FROM claims WHERE session_id = ?) ORDER BY id', [SESSION]);
    return { status: view?.status ?? null, readings: view?.readings ?? [], verdict: JSON.stringify({ claims, verdicts }) };
  } finally {
    await record.close();
    for (const f of [copy, `${copy}-wal`, `${copy}-shm`]) rmSync(f, { force: true });
  }
}

async function judge(bin: string, planted?: string): Promise<string[]> {
  const dir = tmp('2615a');
  const path = join(dir, 'record.sqlite');
  try { await seed(path); } catch (e) { expect.fail(`BLOCKED: the test could not seed ${SESSION}'s state and verdict in a record: ${(e as Error).message}`); }
  const before = await rowOf(path, dir);
  if (before.status !== 'waiting' || !before.verdict.includes('"PASS"')) expect.fail(`BLOCKED: the seeded record doesn't give ${SESSION} the state waiting and a PASS verdict: ${JSON.stringify(before)}`);
  const known = before.readings.length;
  const log = join(dir, 'status.log');
  const program = join(dir, 'status-steps.cjs');
  writeFileSync(program, PROGRAM);
  writeFileSync(`${log}.config.json`, JSON.stringify({ query: QUERY, answer_bytes: ANSWER.length, reports: REPORTS.map((r) => r.bytes) }));
  const failures: string[] = [];
  await withServe(bin, setup(dir, planted, { record: path }), async (s: Serve) => {
    const opened = openedOf(await s.call(openCall(0, TERMINAL, { session: SESSION, cols: 120, rows: 36, program: { argv: [process.execPath, program, log, `${log}.config.json`], env: { HOME: dir, PATH: '/usr/bin:/bin', TERM: 'xterm-256color', LANG: 'en_US.UTF-8' }, cwd: dir } }), 120_000), `${SESSION}'s terminal`);
    for (const p of [opened.host, opened.program]) if (p) s.known.add(p.pid);
    const asked = await waitFor(() => existsSync(`${log}.answered`), (v) => v, 30_000); // deadline: the program starts and waits at most 2 s for the answer
    expect(asked, `the program on ${SESSION}'s terminal sent the program-status query (${shown(QUERY)}) and stopped waiting for its answer within 30 s`).toBe(true);
    let seen = known;
    for (let i = 0; i < REPORTS.length; i++) {
      const report = REPORTS[i]!;
      writeFileSync(`${log}.go${i}`, '1');
      const sent = await waitFor(() => existsSync(`${log}.sent${i}`), (v) => v, 10_000); // deadline: the program polls for its go file every 20 ms
      expect(sent, `the program wrote ${nameOf(report)} to its terminal within 10 s`).toBe(true);
      const row = await waitFor(() => rowOf(path, dir), (r) => r.readings.length > seen && isReading(report, r.readings[r.readings.length - 1]!), 15_000, 200); // deadline: the hub writes the reading to the record as the report arrives
      const newest = row.readings[row.readings.length - 1];
      if (row.readings.length <= seen || !isReading(report, newest!)) failures.push(`${nameOf(report)} is not the newest reading on ${SESSION}'s row within 15 s; its new readings: ${JSON.stringify(row.readings.slice(known))}`);
      else seen = row.readings.length;
      if (row.status !== before.status) failures.push(`${nameOf(report)} set ${SESSION}'s state: it was ${String(before.status)} and is ${String(row.status)} once that reading shows`);
      if (row.verdict !== before.verdict) failures.push(`${nameOf(report)} changed ${SESSION}'s verdict: it was ${before.verdict} and is ${row.verdict} once that reading shows`);
    }
  });
  const after = await rowOf(path, dir);
  const last = REPORTS[REPORTS.length - 1]!;
  if (after.status !== before.status && !failures.some((f) => f.includes(' set '))) failures.push(`${nameOf(last)} set ${SESSION}'s state: it was ${String(before.status)} and is ${String(after.status)} after the last reading`);
  if (after.verdict !== before.verdict && !failures.some((f) => f.includes(' changed '))) failures.push(`${nameOf(last)} changed ${SESSION}'s verdict: it was ${before.verdict} and is ${after.verdict} after the last reading`);
  const fresh = after.readings.slice(known);
  let from = 0;
  for (const report of REPORTS) {
    const at = fresh.findIndex((text, i) => i >= from && isReading(report, text));
    if (at < 0) failures.push(`${nameOf(report)} is not on ${SESSION}'s row after the readings before it, in order; its new readings: ${JSON.stringify(fresh)}`);
    else from = at + 1;
  }
  const answered = readText(log);
  if (answered !== ANSWER) failures.push(`the program-status query (${shown(QUERY)}) got ${shown(answered) || 'nothing'} back, not exactly ${shown(ANSWER)}`);
  return failures;
}

describe('#990.52974851 program status: readings on the session row, never a state', () => {
  const show = useShow();

  it('#990.52974851 a program that sends the program-status query and reports working, blocked and done shows the three readings on its session row in order, and the session state and verdict do not change', async () => {
    const failures = await judge(show());
    expect(failures, failures.join('\n')).toEqual([]);
  }, 300_000); // deadline: one serve, a program, three readings, each read back from the record

  it('#990.52974851 a planted reading that sets the state (status_sets_state) fails, naming the reading', async () => {
    const failures = await judge(show(), 'status_sets_state');
    const named = failures.filter((f) => / set sess-alpha's state/.test(f));
    expect(named.length, `the planted run's check fails on the state, naming a reading; its failures: ${JSON.stringify(failures)}`).toBeGreaterThan(0);
    expect(named[0], 'the failure names the reading that set the state').toMatch(/^the (working|blocked|done) reading \(/);
    expect(failures.filter((f) => / is not (the newest reading|on sess-alpha's row)/.test(f)), 'the planted run still shows the readings, so it fails on the state alone').toEqual([]);
  }, 300_000); // deadline: one serve, a program, three readings, each read back from the record
});
