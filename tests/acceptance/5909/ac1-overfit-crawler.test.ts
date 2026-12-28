import { beforeAll, expect, test } from 'vitest';
import { AC, DOC, HELD_OUT_RUNS, LOCKED_RUNS, LOCKED_SEED, Pool, TIMEOUT, cleanCrawler, crawlerPlaytest, gateRun, heldOutOf, heldOutRun, macOnly, openHub, putPiece, seedsOf, sessionRun, shown } from './helpers.ts';
import { crawlerWithAnExitOnlyFor } from './crawler-twin.ts';

let pool: Pool;
beforeAll(async () => { macOnly(); pool = await Pool.open(2); }, TIMEOUT);

test(`${AC[1]} the fixture crawler passes its locked runs and its held-out runs at the gate`, async () => {
  const hub = await openHub(pool);
  const gate = await gateRun(hub, crawlerPlaytest(cleanCrawler()));
  expect(gate.outcome, shown(gate)).toBe('passed');
  expect(gate.runs, 'runs keeps the locked runs alone').toHaveLength(LOCKED_RUNS);
  const list = heldOutOf(gate, 1);
  expect(list).toHaveLength(HELD_OUT_RUNS);
  expect(list.map((h) => h.outcome['kind'])).toEqual(list.map(() => 'reached'));
}, TIMEOUT);

test(`${AC[1]} twin: a crawler with a reachable exit only for the locked seed's 20 runs passes those and fails at the gate`, async () => {
  const hub = await openHub(pool);
  const overfit = putPiece(DOC.lag, crawlerWithAnExitOnlyFor(seedsOf(LOCKED_SEED, LOCKED_RUNS), LOCKED_SEED));
  const input = crawlerPlaytest(overfit);

  const session = await sessionRun(hub, input);
  expect(session.outcome, `the 20 locked runs pass: ${shown(session)}`).toBe('passed');

  const gate = await gateRun(hub, input);
  expect(gate.outcome, shown(gate)).toBe('failed');
  const [first] = heldOutOf(gate, 1);
  const missed = gate.failures.filter((f) => f.message.startsWith('playtest.goal_missed'));
  expect(missed[0]?.test, shown(gate)).toBe(heldOutRun(0, 0));
  expect(missed[0]!.message, 'playtest.goal_missed names the first held-out seed').toContain(`(seed ${first!.seed})`);
  expect(gate.failures.filter((f) => /^bot \d+ run \d+$/.test(f.test)), 'no locked run fails').toEqual([]);
}, TIMEOUT);
