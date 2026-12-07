import { describe, expect, it } from 'vitest';
import { EVENTS, PLANT, ROWS, eventsReport, judgeEvents } from './helpers.ts';

const LONG = 5_400_000;

describe('AC2 a 1,000-row session and inbox list receiving 200 hub events a second patches at most 2 rows per event and scans view.events 0 times', () => {
  it('AC2 each of 1,000 hub events patches at most 2 rows, names the row it changed, shows the change and scans view.events 0 times', () => {
    const r = eventsReport();
    expect(r.rows, `the fixture lists ${ROWS} rows: 900 sessions and 100 asks`).toBe(ROWS);
    expect(r.events.length, `the run fed ${EVENTS} events`).toBe(EVENTS);
    const v = judgeEvents(r);
    console.log(`AC2 shipped: ${v.claim}; most rebuilt in one event ${Math.max(...r.events.map((e) => e.rebuilt))}, scans ${r.events.reduce((s, e) => s + e.scanned, 0)}`);
    expect(v.findings, 'nothing found').toEqual([]);
    expect(v.claim).toBe('PASS');
  }, LONG);

  it('AC2 the list patched through 1,000 events equals the list built whole from the same record', () => {
    const r = eventsReport();
    expect(r.differs, 'every row and heading the patches kept equals the one a whole build of the record gives').toEqual([]);
  }, LONG);

  it('AC2 a planted builder reconstructing all 1,000 rows per event fails the rebuilt-row counter', () => {
    const r = eventsReport({ plant: PLANT.rebuildsEveryRow });
    expect(r.plant, 'the planted run read its plant').toBe(PLANT.rebuildsEveryRow);
    const v = judgeEvents(r);
    console.log(`AC2 planted ${PLANT.rebuildsEveryRow}: ${v.claim}: ${v.findings.slice(0, 2).join('; ')}`);
    expect(v.claim, 'the judge fails the planted builder').toBe('FAIL');
    const most = Math.max(...r.events.map((e) => e.rebuilt));
    expect(most, 'the rebuilt-row counter reads every row of the list in one event').toBeGreaterThanOrEqual(ROWS);
    expect(v.findings.some((f) => new RegExp(`rebuilt ${most} rows`).test(f)), `a finding names the ${most} rows rebuilt`).toBe(true);
  }, LONG);

  it('AC2 a planted row that walks view.events for its session fails the event-scan counter', () => {
    const r = eventsReport({ plant: PLANT.rowsScanEvents });
    expect(r.plant, 'the planted run read its plant').toBe(PLANT.rowsScanEvents);
    const v = judgeEvents(r);
    console.log(`AC2 planted ${PLANT.rowsScanEvents}: ${v.claim}: ${v.findings.slice(0, 2).join('; ')}`);
    expect(v.claim, 'the judge fails the planted scan').toBe('FAIL');
    expect(v.findings.some((f) => /scanned view\.events/.test(f)), 'a finding names the view.events scans').toBe(true);
  }, LONG);
});
