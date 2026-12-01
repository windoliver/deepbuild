import { describe, expect, it } from 'vitest';
import { jobRecordingOrBlocked, newestCoveredVersion, sessionRecordingOrBlocked } from './helpers.ts';

describe('AC1: the corpus holds both recordings for the newest covered version; without them every other criterion reads BLOCKED, never PASS', () => {
  it('AC1: the corpus holds, for the newest covered version, a recording of a session with hooks whose turn ended on its context limit, saying which hook fired, with what error, and what the transcript error entry holds', () => {
    const s = sessionRecordingOrBlocked('AC1');
    const payload = s.cases[s.stopAt]!.payload;
    console.log(`AC1 session recording ${s.ref}/events.jsonl:${s.stopAt + 1}: hook ${payload.hook_event_name}, error ${JSON.stringify(payload.error ?? null)}; transcript error entries: ${JSON.stringify(s.transcript.filter((e) => e.isApiErrorMessage === true).map((e) => e.error ?? null))}`);
    expect(s.version, `${s.ref} is a set of the newest covered version`).toBe(newestCoveredVersion());
    expect(s.transcript.length, `${s.ref}/transcript.jsonl holds the session's transcript`).toBeGreaterThan(0);
    expect(s.cases.filter((c) => !Array.isArray(c.expect)).length, `${s.ref}: every recorded payload is stored with the events its adapter must map it to`).toBe(0);
  });

  it('AC1: the corpus holds, for the newest covered version, a recording of a -p job whose turn ended on its context limit, saying what its result line carries', () => {
    const j = jobRecordingOrBlocked('AC1');
    console.log(`AC1 job recording ${j.ref}/${j.file}: result line is_error ${JSON.stringify(j.resultLine.is_error ?? null)}, terminal_reason ${JSON.stringify(j.resultLine.terminal_reason)}, subtype ${JSON.stringify(j.resultLine.subtype ?? null)}`);
    expect(typeof j.resultLine.is_error, `${j.ref}/${j.file}: the result line carries its error flag`).toBe('boolean');
  });

  it.each(['AC2', 'AC3', 'AC4', 'AC5', 'AC6'])('AC1: %s reads BLOCKED, never PASS, without both recordings', (criterion) => {
    sessionRecordingOrBlocked(criterion);
    jobRecordingOrBlocked(criterion);
  });
});
