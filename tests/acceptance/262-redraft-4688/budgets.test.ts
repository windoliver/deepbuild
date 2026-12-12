import { expect, test } from 'vitest';
import { bench, driveDay, fitReference, fiveRuns, ID, openDay, pastBatches, pastRun, plantLoad, refreshRun, RUN_FLOOR_MS, seeded, type Runs } from './helpers.ts';

const BATCH_FILES_LIMIT = 60_000_000;
const RECORD_LIMIT = 5_000_000;
const REFRESH_MS = 1;
const PAST_P50_MS = 1;

test(`${ID} budgets of the 500-series day: batch files under 60 MB, its batch and rollup events with their indexes under 5 MB of record, a landed batch's 500 bound values refreshed in under 1 ms, a past value resolved in under 1 ms at p50 with p95 reported`, async (ctx) => {
  const w = await openDay();
  const day = await driveDay(w);
  expect(day.refused.slice(0, 5), 'every call of the day, 00:00:00 to 23:59:50, lands one batch').toEqual([]);
  expect(day.counts, 'the day adds 8,640 reading.batch events and, once its windows close, 1,464 reading.rollup events').toEqual({ 'reading.batch': 8_640, 'reading.rollup': 1_464 });
  const bytesSaid = `${day.batchBytes.toLocaleString('en-US')} bytes; 4,320,000 values at 12 bytes is 51,840,000`;
  console.log(`${ID} batch files: ${bytesSaid}; batch and rollup events with their indexes add ${day.recordAdded.toLocaleString('en-US')} bytes to the record`);
  expect(day.batchBytes, `FAIL the day's batch files sum to ${bytesSaid}, not under ${BATCH_FILES_LIMIT.toLocaleString('en-US')}`).toBeLessThan(BATCH_FILES_LIMIT);
  expect(day.recordAdded, `FAIL the day's batch and rollup events with their indexes add ${day.recordAdded.toLocaleString('en-US')} bytes to the record, not under ${RECORD_LIMIT.toLocaleString('en-US')}`).toBeLessThan(RECORD_LIMIT);

  const b = await bench();
  const batches = await pastBatches(w);
  expect(batches.length, 'the day\'s batches from 01:00:00 on are in the record to resolve').toBeGreaterThan(8_000);
  const next = seeded(262);
  await refreshRun(w, 10);
  await pastRun(w, batches, next, 200);
  const planted = plantLoad();
  let refresh: Runs, past: Runs;
  try {
    refresh = await fiveRuns(b, () => refreshRun(w, 50, RUN_FLOOR_MS));
    past = await fiveRuns(b, () => pastRun(w, batches, next, 1_000, RUN_FLOOR_MS));
  } finally {
    planted.restore();
  }
  expect(refresh.wrong, 'each refresh reads the landed batch\'s 500 values').toEqual([]);
  expect(past.wrong, 'each past value reads the value of the batch at its log position').toEqual([]);

  const machine = b.fingerprint();
  const fit = fitReference(b, machine);
  const judged = [
    { what: `a landed batch's 500 bound values refresh in under ${REFRESH_MS} ms in all`, limit: REFRESH_MS, r: refresh },
    { what: `a value at a past log position resolves in under ${PAST_P50_MS} ms at p50`, limit: PAST_P50_MS, r: past },
  ].map(({ what, limit, r }) => {
    const verdict = b.judgeLimit({ limit, runs: r.runs, fingerprint: machine, loads: r.loads, idle: r.idle });
    const said = `${what}: ${verdict.status}${verdict.reason ? `: ${verdict.reason}` : ''}; runs ${r.notes.join('; ')}; idle ${JSON.stringify(r.idle)} thousandths of a core; one-minute load planted at ${planted.load}`;
    console.log(`${ID} ${said}`);
    return { verdict, said, idleEnough: r.idle.every((cores) => cores !== null && cores >= 1000) };
  });
  for (const { verdict, said } of judged) expect(verdict.status, `FAIL ${said}`).not.toBe('FAIL');
  for (const { verdict, said } of judged) expect(verdict.status, `BLOCKED ${said}`).toMatch(/^(PASS|INCONCLUSIVE)$/);
  for (const { verdict, said, idleEnough } of judged) {
    if (fit && idleEnough) expect(verdict.status, `the judge read the load: every run left a core or more idle on a fit reference Mac, yet ${said}`).not.toBe('INCONCLUSIVE');
  }
  const open = judged.filter(({ verdict }) => verdict.status !== 'PASS');
  if (open.length) ctx.skip(`INCONCLUSIVE: ${open.map(({ said }) => said).join(' | ')}`);
  expect(judged.map(({ verdict }) => verdict.status)).toEqual(['PASS', 'PASS']);
}, 3_600_000); // deadline: a 24 h test-clock day of 8,640 series calls through a sandboxed plug-in, then ten timed runs
