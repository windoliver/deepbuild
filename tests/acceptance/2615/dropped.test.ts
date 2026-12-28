import { describe, expect, it } from 'vitest';
import {
  ST, b64, newDir, openSession, readRecord, readingEvents, recordSetup, recordsText, report, runStep, seedRecord, statusRecords, stepper,
  useShow, waitFor, withServe,
} from './helpers.ts';

const show = useShow();

const PREFIX = 'state=working:app=fixture:pad=';
const OVERSIZE_BODY = `${PREFIX}${'A'.repeat(4097 - 7 - ST.length - PREFIX.length)}`;

const DROPPED: { label: string; pairs: string }[] = [
  { label: 'the report with no state', pairs: `app=fixture:msg=${b64('no state')}` },
  { label: 'the report state=paused', pairs: 'state=paused' },
  { label: 'the report whose id is nine levels deep', pairs: 'state=working:id=a/b/c/d/e/f/g/h/i' },
  { label: 'the report whose msg decodes to two lines', pairs: 'state=working:msg=bGluZSBvbmUKbGluZSB0d28=' },
  { label: 'the sequence of 4,097 bytes', pairs: OVERSIZE_BODY },
];
const FIRST = `state=idle:app=fixture:msg=${b64('before')}`;
const LAST = `state=done:msg=${b64('sentinel')}`;

interface Dropped { problems: string[] }

async function play(bin: string, planted?: string): Promise<Dropped> {
  const { dir, db } = newDir('dropped');
  const before = await seedRecord(db, false);
  const p = stepper(dir, [{ send: report(FIRST) }, ...DROPPED.map((d) => ({ send: report(d.pairs) })), { send: report(LAST) }]);
  const problems: string[] = [];
  await withServe(bin, recordSetup(dir, db, planted), async (s) => {
    await openSession(s, p);
    await runStep(s, p, 0);
    let held = await statusRecords(s);
    expect(held.records.map((r) => `${r.id}|${r.state}|${r.msg}`), 'the first report is kept as the root record, its msg decoded').toEqual(['|idle|before']);
    for (let i = 0; i < DROPPED.length; i++) {
      await runStep(s, p, i + 1);
      const now = await statusRecords(s);
      if (recordsText(now.records) !== recordsText(held.records)) problems.push(`${DROPPED[i]!.label} was kept: the records were ${recordsText(held.records)} and are ${recordsText(now.records)}`);
      held = now;
    }
    await runStep(s, p, DROPPED.length + 1);
    await waitFor(() => readingEvents(db, before.lastPos).map((e) => e.data).join('\n'), (t) => t.includes('sentinel'), 30_000, 200);
  });
  const after = await readRecord(db, before);
  const kept = after.readings.filter((r) => !r.includes('before') && !r.includes('sentinel'));
  if (!after.readings.some((r) => r.includes('sentinel'))) problems.push(`the last report's reading never reached the session's row: ${JSON.stringify(after.readings)}`);
  for (const r of kept) problems.push(`a dropped report became the reading "${r.slice(0, 200)}"`);
  return { problems };
}

describe('#2615.cde74358 a report the protocol refuses is dropped whole', () => {
  it('#2615.cde74358 a report with no state, state=paused, an id nine levels deep, a msg that decodes to two lines and a sequence of 4,097 bytes are each dropped whole, and the record before each is left as it was', async () => {
    expect(Buffer.byteLength(report(OVERSIZE_BODY), 'latin1'), 'the oversize sequence, ESC through its end').toBe(4097);
    const d = await play(show());
    expect(d.problems, 'each listed report dropped whole').toEqual([]);
  }, 900_000);

  it.each([
    ['status_keeps_no_state', 'the report with no state'],
    ['status_keeps_unknown_state', 'the report state=paused'],
    ['status_keeps_deep_id', 'the report whose id is nine levels deep'],
    ['status_keeps_control_msg', 'the report whose msg decodes to two lines'],
    ['status_keeps_oversize', 'the sequence of 4,097 bytes'],
  ])('#2615.cde74358 a planted reader that keeps one of them (%s) fails, naming %s', async (planted, label) => {
    const d = await play(show(), planted);
    expect(d.problems.some((m) => m.startsWith(`${label} was kept`)), `the planted ${planted} fails, naming ${label}: ${JSON.stringify(d.problems)}`).toBe(true);
  }, 900_000);
});
