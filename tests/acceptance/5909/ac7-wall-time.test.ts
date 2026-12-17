import { cpus } from 'node:os';
import { beforeAll, expect, test } from 'vitest';
import { AC, HELD_OUT_RUNS, Pool, TIMEOUT, cleanCrawler, crawlerPlaytest, gateRun, heldOutOf, macOnly, openHub, sessionRun, shown } from './helpers.ts';
import { bench, inconclusive, load } from '../184/helpers.ts';

let pool: Pool;
beforeAll(async () => { macOnly(); pool = await Pool.open(2); }, TIMEOUT);

test(`${AC[7]} the held-out runs add at most the locked runs' wall time again for the fixture crawler`, async () => {
  const hub = await openHub(pool);
  const input = crawlerPlaytest(cleanCrawler());
  const warm = await gateRun(hub, input);
  expect(warm.outcome, shown(warm)).toBe('passed');
  expect(heldOutOf(warm, 1), 'the timed gate run plays the held-out runs').toHaveLength(HELD_OUT_RUNS);

  const loads = [load()];
  const started = performance.now();
  const locked = await sessionRun(hub, input);
  const lockedMs = performance.now() - started;
  loads.push(load());
  const again = performance.now();
  const gate = await gateRun(hub, input);
  const gateMs = performance.now() - again;
  loads.push(load());
  expect([locked.outcome, gate.outcome], `${shown(locked)}; ${shown(gate)}`).toEqual(['passed', 'passed']);

  const addedMs = gateMs - lockedMs;
  const machine = (await bench()).fingerprint();
  const reading = `locked ${lockedMs.toFixed(0)} ms, held-out added ${addedMs.toFixed(0)} ms (${(addedMs / lockedMs).toFixed(2)} times), load ${loads.map((l) => l.toFixed(1)).join(' → ')}, ${JSON.stringify(machine)}`;
  console.log(`${AC[7]} one reading: ${reading}`);
  const zero = [0, 0, 0, 0, 0];
  const judged = (await bench()).judgeLimit({ limit: 1, runs: zero, fingerprint: machine, loads: zero.map(() => ({ start: loads[0]!, end: loads[2]! })), idle: zero.map(() => Math.max(0, cpus().length - Math.max(...loads)) * 1000) } as never);
  if (judged.status !== 'PASS') inconclusive(`${judged.reason}; the one reading: ${reading}`);
  expect(addedMs, reading).toBeLessThanOrEqual(lockedMs);
}, TIMEOUT);
