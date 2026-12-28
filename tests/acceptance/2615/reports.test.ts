import { describe, expect, it } from 'vitest';
import {
  ANSWER_BODY, BEL, QUERY_BEL, QUERY_ST, ST, aboutAlpha, newDir, openSession, readRecord, readingEvents, recordSetup, report, runStep,
  seedRecord, shown, stepper, useShow, waitFor, withServe, type After, type Before,
} from './helpers.ts';

const show = useShow();

const REPORTS = ['state=working:app=fixture', 'state=blocked:kind=permission:msg=QXBwcm92ZSBkZXBsb3k/', 'state=done'];
const STATE_KINDS = new Set(['session.attention', 'session.state', 'agent.stop', 'user.ask', 'permission.request', 'claim.made', 'verdict.made', 'verdict.stale']);

interface Played { answers: { st: string; bel: string }; before: Before; after: After }

const runs = new Map<string, Promise<Played>>();
function played(planted?: string): Promise<Played> {
  const key = planted ?? '';
  if (!runs.has(key)) runs.set(key, play(show(), planted));
  return runs.get(key)!;
}

async function play(bin: string, planted?: string): Promise<Played> {
  const { dir, db } = newDir('reports');
  const before = await seedRecord(db, true);
  const p = stepper(dir, [
    { send: QUERY_ST, collect_ms: 2000 },
    ...REPORTS.map((r) => ({ send: report(r) })),
    { send: QUERY_BEL, collect_ms: 2000 },
  ]);
  const answers = await withServe(bin, recordSetup(dir, db, planted), async (s) => {
    await openSession(s, p);
    const st = await runStep(s, p, 0);
    for (let i = 1; i <= REPORTS.length; i++) await runStep(s, p, i);
    const bel = await runStep(s, p, REPORTS.length + 1);
    await waitFor(() => readingEvents(db, before.lastPos).length, (n) => n >= REPORTS.length, 30_000, 200);
    return { st, bel };
  });
  return { answers, before, after: await readRecord(db, before) };
}

function answerProblems(p: Played): string[] {
  const f: string[] = [];
  for (const [name, got, end] of [['ESC \\', p.answers.st, ST], ['BEL', p.answers.bel, BEL]] as const) {
    const want = `${ANSWER_BODY}${end}`;
    if (got === want) continue;
    if (got === '') { f.push(`the query ended by ${name} got no answer in 2 s`); continue; }
    f.push(`the query ended by ${name} was answered "${shown(got)}", not "${shown(want)}"`);
  }
  return f;
}

function readingProblems(a: After): string[] {
  const f: string[] = [];
  for (const r of a.readings) if (/state=/.test(r)) f.push(`the row shows the reading "${r}": the report kept as one word, not read as pairs`);
  if (a.readings.length !== 3) f.push(`the row shows ${a.readings.length} new readings, not three: ${JSON.stringify(a.readings)}`);
  const [w, b, d] = a.readings;
  if (w !== undefined && !/\bworking\b/.test(w)) f.push(`the first reading "${w}" is not the working report`);
  if (b !== undefined && !(/\bblocked\b/.test(b) && /\bpermission\b/.test(b) && b.includes('Approve deploy?'))) f.push(`the second reading "${b}" does not show blocked, its kind permission and the words "Approve deploy?"`);
  if (d !== undefined && !/\bdone\b/.test(d)) f.push(`the third reading "${d}" is not the done report`);
  return f;
}

const stateOf = (data: string): string => {
  try {
    const o = JSON.parse(data) as Record<string, unknown>;
    return String(o['state'] ?? o['status'] ?? o['to'] ?? data.slice(0, 80));
  } catch { return data.slice(0, 80); }
};

function stateProblems(p: Played): string[] {
  const f: string[] = [];
  for (const e of p.after.added) {
    if (!STATE_KINDS.has(e.kind)) continue;
    if (!(aboutAlpha(e) || e.kind.startsWith('verdict.') || e.kind === 'claim.made')) continue;
    f.push(`a report set the session's state to "${stateOf(e.data)}" (${e.kind} ${e.data.slice(0, 120)})`);
  }
  if (p.after.status !== p.before.status) f.push(`a report set the session's state to "${p.after.status}"; it was "${p.before.status}"`);
  if (p.after.verdicts !== p.before.verdicts) f.push('the session\'s verdicts changed while only reports arrived');
  return f;
}

describe('#2615.7abf9a73 the query is answered in the protocol\'s own bytes', () => {
  it('#2615.7abf9a73 a fixture program that sends the OSC 7501 query and waits 2 s reads an answer that begins ESC ] 7501 ; ? and lists the five states and the three kinds, ended as its query was, and nothing else', async () => {
    const p = await played();
    expect(answerProblems(p), 'the answer to each query').toEqual([]);
  }, 900_000);

  it('#2615.7abf9a73 the emulator as on main, planted, answers working;blocked;done;failed and fails, naming the answer', async () => {
    const p = await played('status_query_old_form');
    const f = answerProblems(p);
    expect(f.some((m) => m.includes('working;blocked;done;failed')), `the planted status_query_old_form fails, naming its answer: ${JSON.stringify(f)}`).toBe(true);
  }, 900_000);
});

describe('#2615.d4221ee6 three reports read as readings, in order', () => {
  it('#2615.d4221ee6 after state=working:app=fixture, state=blocked:kind=permission:msg=QXBwcm92ZSBkZXBsb3k/ and state=done the session\'s row shows three readings in that order, the second with its kind and the words "Approve deploy?"', async () => {
    const p = await played();
    expect(readingProblems(p.after), 'the three readings').toEqual([]);
  }, 900_000);

  it('#2615.d4221ee6 main\'s reader, planted, shows state=blocked:kind=permission:... as one word and fails, naming it', async () => {
    const p = await played('status_reader_old_form');
    const f = readingProblems(p.after);
    expect(f.some((m) => m.includes('state=blocked:kind=permission') && m.includes('one word')), `the planted status_reader_old_form fails, naming the one-word reading: ${JSON.stringify(f)}`).toBe(true);
  }, 900_000);
});

describe('#2615.272e397b a report is a reading, never a state', () => {
  it('#2615.272e397b after the three reports the session\'s state (waiting) and its verdict are what they were before the first', async () => {
    const p = await played();
    expect(p.before.status, 'the session was waiting on a permission prompt before the reports').toBe('waiting');
    expect(p.before.verdicts.length > 2, 'a verdict was recorded before the reports').toBe(true);
    expect([...readingProblems(p.after), ...stateProblems(p)], 'the three readings arrived and nothing else moved').toEqual([]);
  }, 900_000);

  it('#2615.272e397b a planted hub that sets the session\'s state from a report fails, naming the state', async () => {
    const p = await played('status_sets_state');
    expect(readingProblems(p.after), 'the planted hub reads the reports right otherwise').toEqual([]);
    const f = stateProblems(p);
    expect(f.some((m) => /a report set the session's state to "[^"]+"/.test(m)), `the planted status_sets_state fails, naming the state: ${JSON.stringify(f)}`).toBe(true);
  }, 900_000);
});
