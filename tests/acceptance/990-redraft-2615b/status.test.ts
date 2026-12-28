import Database from 'better-sqlite3';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { letters, openRecord, ulid } from '../../../packages/record/src/index.ts';
import type { Connection } from '../../../packages/record/src/index.ts';
import { recordVerdict, verdict } from '../../../packages/verdicts/src/index.ts';
import { check, claim, commitOf, run } from '../28/helpers.ts';
import {
  ALPHA, ESC, fileText, openedOf, openCall, readBytes, script, setup, shown, tmp, useShow, waitFor, withServe,
} from '../990/helpers.ts';

const show = useShow();

const ST = `${ESC}\\`;
const QUERY = `${ESC}]7501;?${ST}`;
const ANSWER = `${ESC}]7501;?:states=idle,working,done,blocked,error:kinds=permission,question,auth${ST}`;
const b64 = (text: string): string => Buffer.from(text, 'utf8').toString('base64');
const BLOCKED_MSG = 'waiting on your review of the plan';
const DONE_MSG = 'all checks ran';

interface Report { state: string; bytes: string; holds: string[] }
const REPORTS: Report[] = [
  { state: 'working', bytes: `${ESC}]7501;state=working:app=claude-code${ST}`, holds: [] },
  { state: 'blocked', bytes: `${ESC}]7501;state=blocked:kind=permission:app=claude-code:msg=${b64(BLOCKED_MSG)}${ST}`, holds: ['permission', BLOCKED_MSG] },
  { state: 'done', bytes: `${ESC}]7501;state=done:app=claude-code:msg=${b64(DONE_MSG)}${ST}`, holds: [DONE_MSG] },
];
const STATE_WORD = /\b(?:idle|working|done|blocked|error)\b/;
const SEEDED_STATE = 'stuck';
const CHANGING = /^(?:session\.(?:attention|state|end|gone)|verdict\.|ask\.)/;

const CORE: Connection = { writer: 'core', actor: 'you', scope: 'you', session: ALPHA.id };
const COMMIT = commitOf('990-status');
const UNIT = check('unit:status-readings');

interface Outcome {
  answer: string[];
  readings: string[];
  unchanged: string[];
}

const jsonOf = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (typeof x === 'bigint' ? x.toString() : x));

function eventsAfter(path: string, after: number): { log_pos: number; kind: string; session: string | null; data: string }[] {
  const db = new Database(path, { readonly: true, fileMustExist: true });
  try {
    return db.prepare('SELECT log_pos, kind, session_id AS session, data FROM events WHERE log_pos > ? ORDER BY log_pos').all(after) as { log_pos: number; kind: string; session: string | null; data: string }[];
  } finally {
    db.close();
  }
}

async function play(bin: string, planted?: string): Promise<Outcome> {
  const dir = tmp('st');
  const path = join(dir, 'record.db');
  const seeded = await openRecord({ path, now: () => Date.now() });
  const at0 = Date.now();
  await seeded.append(CORE, { v: 2, id: ulid(at0), kind: 'session.attention', ts: at0, subject: `session:${letters(ALPHA.id)}`, data: { state: SEEDED_STATE } });
  const unit = run(UNIT, COMMIT, 'passed');
  const made = verdict(claim({ agent: `session:${letters(ALPHA.id)}`, commit: COMMIT, checks: [UNIT], runs: [unit] }));
  const seededVerdict = await recordVerdict(seeded, made, at0 + 1);
  const before = await seeded.session(ALPHA.id);
  const verdictsBefore = jsonOf((await seeded.table('verdicts')).rows);
  await seeded.close();
  expect(before?.status, `the seeded session ${ALPHA.id} is ${SEEDED_STATE} in the record before the program runs`).toBe(SEEDED_STATE);
  expect(verdictsBefore, 'the seeded verdict is in the record before the program runs').toContain(seededVerdict.id);

  const log = join(dir, 'status.log');
  const program = script(dir, 'status', log, { query: QUERY, reports: REPORTS.map((r) => r.bytes), gap_ms: 400 });
  await withServe(bin, setup(dir, planted, { record: path }), async (s) => {
    const opened = openedOf(await s.call(openCall(0, 'T1', { session: ALPHA.id, cols: 120, rows: 36, program }), 120_000), 'the session\'s terminal'); // deadline: deep-show serve opens the terminal and starts its program well within 2 minutes
    for (const p of [opened.host, opened.program]) if (p) s.known.add(p.pid);
    await waitFor(() => fileText(`${log}.done`), (t) => t !== '', 30_000); // deadline: the program asks, waits at most 2 s for the answer, then sends three reports 400 ms apart
    await waitFor(() => eventsAfter(path, seededVerdict.log_pos).filter((e) => e.kind === 'session.reading').length, (n) => n >= REPORTS.length, 15_000); // deadline: the three readings reach the record soon after the reports
  });

  const answer: string[] = [];
  const got = readBytes(log).toString('latin1');
  if (got !== ANSWER) answer.push(`the program-status query's answer: the program read ${shown(got) || 'nothing'}, where the design's answer is ${shown(ANSWER)} and nothing else`);

  const record = await openRecord({ path, now: () => Date.now() });
  let after: Awaited<ReturnType<typeof record.session>>;
  let verdictsAfter = '';
  try {
    await record.rebuild();
    after = await record.session(ALPHA.id);
    verdictsAfter = jsonOf((await record.table('verdicts')).rows);
  } finally {
    await record.close();
  }

  const readings: string[] = [];
  const shownReadings = (after?.readings ?? []).filter((r) => STATE_WORD.test(r));
  if (shownReadings.length !== REPORTS.length) {
    readings.push(`the session's row shows ${shownReadings.length} program-status readings, not ${REPORTS.length}: ${JSON.stringify(after?.readings ?? null)}`);
  }
  REPORTS.forEach((r, i) => {
    const reading = shownReadings[i];
    if (reading === undefined) return;
    if (!new RegExp(`\\b${r.state}\\b`).test(reading)) readings.push(`reading ${i + 1} on the row should be the ${r.state} report's, in order: it is ${JSON.stringify(reading)}`);
    for (const h of r.holds) if (!reading.includes(h)) readings.push(`the ${r.state} reading should show ${JSON.stringify(h)} (its kind or its decoded msg): it is ${JSON.stringify(reading)}`);
    if (reading.includes('msg=') || [BLOCKED_MSG, DONE_MSG].some((m) => reading.includes(b64(m).replace(/=+$/, '')))) readings.push(`the ${r.state} reading shows the report's encoded text, not its decoded msg: ${JSON.stringify(reading)}`);
  });

  const unchanged: string[] = [];
  const added = eventsAfter(path, seededVerdict.log_pos);
  const written = added.filter((e) => e.kind === 'session.reading');
  const last = written.length ? written[written.length - 1]!.data : '(none)';
  for (const e of added) {
    if (!CHANGING.test(e.kind)) continue;
    const near = [...written].reverse().find((w) => w.log_pos < e.log_pos) ?? written.find((w) => w.log_pos > e.log_pos);
    unchanged.push(`the reading ${near ? near.data : '(none written)'} came with a ${e.kind} event ${e.data} for session ${e.session ?? '(none)'}: a reading sets no state and changes no verdict`);
  }
  if (after?.status !== SEEDED_STATE) unchanged.push(`the session's state is ${String(after?.status)} after the readings (last reading: ${last}), where it was ${SEEDED_STATE}: a reading sets no state`);
  if (verdictsAfter !== verdictsBefore) unchanged.push(`the record's verdicts changed after the readings (last reading: ${last}): before ${verdictsBefore.slice(0, 400)}; after ${verdictsAfter.slice(0, 400)}`);
  return { answer, readings, unchanged };
}

describe('#990.52974851 program status: a program\'s working, blocked and done reports are readings on its session\'s row, never its state or verdict', () => {
  it('#990.52974851 a program that sends the program-status query, then reports working, blocked and done, gets the answer, and its session\'s row shows the three readings in order while its state and verdict stay as they were', async () => {
    const o = await play(show());
    expect(o.answer, 'the program-status query is answered as the design gives it').toEqual([]);
    expect(o.readings, 'the session\'s row shows working, blocked and done, in order, with the blocked report\'s kind and the decoded msgs').toEqual([]);
    expect(o.unchanged, 'the readings change neither the session\'s state nor its verdict').toEqual([]);
  }, 600_000); // deadline: the cargo build runs in beforeAll; one serve run takes seconds

  it('#990.52974851 a planted reading that sets the session\'s state (status_sets_state) fails, naming the reading', async () => {
    const o = await play(show(), 'status_sets_state');
    expect(o.unchanged.length, `the planted status_sets_state run is caught: ${JSON.stringify(o)}`).toBeGreaterThan(0);
    expect(o.unchanged[0], 'the failure names the first reading that set the state, the working report\'s').toMatch(/\bworking\b/);
    expect(o.unchanged[0], 'the failure names a reading').toMatch(/^the reading /);
  }, 600_000); // deadline: the cargo build runs in beforeAll; one serve run takes seconds
});
