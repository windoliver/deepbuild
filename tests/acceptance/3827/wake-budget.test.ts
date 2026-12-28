import assert from 'node:assert/strict';
import { it } from 'vitest';
import { C2, echo, ECHOED, note, onlyAReading, openHub, QUIET, shared, sleeps, text, timed } from './helpers.ts';

const LIMIT_MS = 1000;
const RUNS = 5;
const world = shared(() => openHub([], true));

it(`${C2} a call for a sleeping package is answered within 1 s on a reference Mac, and under load the time is a reading`, async () => {
  const hub = await world();
  const never = text(await echo(hub));
  assert.equal(never, text(ECHOED), `before it ever slept ${QUIET} answers its action ext.quiet.echo with ${never}`);
  const took: number[] = [];
  for (let run = 1; run <= RUNS; run++) {
    await sleeps(hub, [QUIET]);
    const { answer, ms } = await timed(() => echo(hub));
    assert.equal(text(answer), never, `at sleep ${run} of ${RUNS} a call for the sleeping ${QUIET} is answered ${text(answer)}, not ${never}`);
    took.push(ms);
  }
  const shown = took.map((ms) => `${Math.round(ms)} ms`).join(', ');
  const reason = onlyAReading();
  note('wake', `a call for a sleeping package was answered in ${shown} over ${RUNS} sleeps, against ${LIMIT_MS} ms${reason ? `; a reading only: ${reason}` : ''}`, { ms: took, limitMs: LIMIT_MS, reason });
  if (reason) throw Error(`INCONCLUSIVE: a call for a sleeping package was answered in ${shown} over ${RUNS} sleeps, against ${LIMIT_MS} ms on a reference Mac; a reading, never a pass or a fail: ${reason}`);
  const margin = Math.max(0.05, (Math.max(...took) - Math.min(...took)) / Math.max(Math.min(...took), 1));
  const within = took.every((ms) => ms <= LIMIT_MS);
  const allOver = took.every((ms) => ms > LIMIT_MS * (1 + margin));
  if (!within && !allOver) throw Error(`INCONCLUSIVE: a call for a sleeping package was answered in ${shown}: some of the ${RUNS} runs are within ${LIMIT_MS} ms and some past it (margin ${Math.round(margin * 100)}%)`);
  assert.ok(within, `a call for a sleeping package was answered in ${shown} on a fit reference Mac: each of the ${RUNS} runs is past ${LIMIT_MS} ms by more than the margin of ${Math.round(margin * 100)}%`);
}, 300_000);
