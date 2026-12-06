import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { judged, p95, settle, shownReadings, timedRuns } from './judging.ts';
import { KEYS_KEPT, openWorld, removeTemp, SESSION_A, SESSION_A_HANDLE, type Made, type World } from './world.ts';

const ID = '#1018.e558130f';
const LIMIT_MS = 5;
const RUNS = 5;
const CLAIMS_A_RUN = 20;
const CARRIED_RATES = CLAIMS_A_RUN + RUNS * CLAIMS_A_RUN;
const UNRUN_RATES_FROM = 1_000_000;

let world: World;
let sessions = 0;
const nextSession = (): string => `session-b${++sessions}`;
const fromA = new Map<number, { run: string; claim: string; outcome: string }>();

const carriedLine = (made: Made): string | undefined => made.verdict?.reasons.find((r) => r.startsWith('rate carried '));
const shownClaim = (made: Made): string => `${made.claim}: ${made.verdict ? `${made.verdict.outcome} (${made.verdict.reasons.join('; ') || 'no reasons'})` : 'no verdict'}${made.run ? `; started ${made.run}` : ''}`;

function carriedFromA(made: Made, rate: number): string | null {
  const a = fromA.get(rate)!;
  if (!made.verdict || made.judged === undefined || made.ready === undefined) return `rate ${rate}: the claim reached no verdict after its checkout: ${shownClaim(made)}`;
  if (made.run !== undefined) return `rate ${rate}: its key holds session A's result, yet the claim started a run of its own: ${shownClaim(made)}`;
  if (carriedLine(made) !== `rate carried ${a.run} from ${a.claim} in ${SESSION_A_HANDLE}`) return `rate ${rate}: the verdict does not name session A's run ${a.run} as carried: ${shownClaim(made)}`;
  if (made.verdict.outcome !== a.outcome) return `rate ${rate}: the carried verdict is ${made.verdict.outcome}, session A's was ${a.outcome}: ${shownClaim(made)}`;
  return null;
}

function ranItsOwn(made: Made, rate: number): string | null {
  if (!made.verdict || made.started === undefined || made.ready === undefined) return `rate ${rate}: no session ran this key, so the claim must start its own run after its checkout: ${shownClaim(made)}`;
  if (carriedLine(made) !== undefined) return `rate ${rate}: no session ran this key, yet the verdict reads it as carried: ${shownClaim(made)}`;
  return null;
}

beforeAll(async () => {
  world = await openWorld();
  const unrun: string[] = [];
  for (let rate = 0; rate < CARRIED_RATES; rate++) {
    const made = await world.claim(SESSION_A, world.repo, rate);
    if (!made.run || !made.verdict) unrun.push(shownClaim(made));
    else fromA.set(rate, { run: made.run, claim: made.claim, outcome: made.verdict.outcome });
  }
  if (unrun.length) throw Error(`BLOCKED: session A's claims must each run the rate check and reach a verdict: ${unrun.slice(0, 3).join(' | ')}`);
  if (world.keys.length !== CARRIED_RATES) throw Error(`BLOCKED: session A's ${CARRIED_RATES} runs must each be kept on a key of their own, and ${world.keys.length} were`);
  await world.keepOtherKeys(KEYS_KEPT - CARRIED_RATES);
},
// deadline: session A's runs and the kept keys are set up once; a hung run or write fails the file instead of holding it
900_000);

afterAll(async () => {
  await world?.close();
  removeTemp();
},
// deadline: closing the record and the checkouts' folder after the file
300_000);

describe('carrying a result across sessions, with 10,000 keys kept', () => {
  it('#1018.e558130f with 10,000 keys kept, a claim in another session whose key holds the result of a run by session A reads it as carried and reaches its verdict within 5 ms at p95 of its checkout being ready, where the merge base would start the own run of the check', async (ctx) => {
    expect(await world.keysKept(), `the record keeps ${KEYS_KEPT} keys before session B's claims`).toBe(KEYS_KEPT);
    const problems: string[] = [];
    let rate = 0;
    const carriedClaim = async (): Promise<number> => {
      const r = rate++;
      const made = await world.claim(nextSession(), world.other, r);
      const why = carriedFromA(made, r);
      if (why) problems.push(why);
      return made.judged !== undefined && made.ready !== undefined ? made.judged - made.ready : Number.NaN;
    };
    for (let i = 0; i < CLAIMS_A_RUN; i++) await carriedClaim();
    const shownRuns: string[] = [];
    const readings = await timedRuns(RUNS, async () => {
      const spans: number[] = [];
      for (let i = 0; i < CLAIMS_A_RUN; i++) spans.push(await carriedClaim());
      shownRuns.push(`p95 ${p95(spans).toFixed(2)} ms, slowest ${Math.max(...spans).toFixed(2)} ms`);
      return p95(spans);
    });
    expect(problems, `every timed claim reads session A's result as carried, naming its run, and starts no run`).toEqual([]);
    const shown = `checkout ready to verdict over ${CLAIMS_A_RUN} carried claims a run: ${shownRuns.join('; ')}; ${shownReadings(readings)}`;
    console.log(`${ID} carried: ${shown}`);
    settle(ctx, await judged(LIMIT_MS, readings), readings, shown);
  },
  // deadline: six rounds of twenty claims, each a real snapshot and checkout, on a loaded machine
  900_000);

  it('#1018.e558130f with 10,000 keys kept, a claim in another session whose key no session has run looks it up and starts its own run within 5 ms at p95 of its checkout being ready, where the merge base starts it at once', async (ctx) => {
    expect(await world.keysKept(), `the record keeps at least ${KEYS_KEPT} keys before the unrun claims`).toBeGreaterThanOrEqual(KEYS_KEPT);
    const problems: string[] = [];
    let rate = UNRUN_RATES_FROM;
    const unrunClaim = async (): Promise<number> => {
      const r = rate++;
      const made = await world.claim(nextSession(), world.other, r);
      const why = ranItsOwn(made, r);
      if (why) problems.push(why);
      return made.started !== undefined && made.ready !== undefined ? made.started - made.ready : Number.NaN;
    };
    for (let i = 0; i < CLAIMS_A_RUN; i++) await unrunClaim();
    const shownRuns: string[] = [];
    const readings = await timedRuns(RUNS, async () => {
      const spans: number[] = [];
      for (let i = 0; i < CLAIMS_A_RUN; i++) spans.push(await unrunClaim());
      shownRuns.push(`p95 ${p95(spans).toFixed(2)} ms, slowest ${Math.max(...spans).toFixed(2)} ms`);
      return p95(spans);
    });
    expect(problems, `every timed claim misses every kept key, starts its own run and reads nothing as carried`).toEqual([]);
    const shown = `checkout ready to the run's start over ${CLAIMS_A_RUN} unrun claims a run: ${shownRuns.join('; ')}; ${shownReadings(readings)}`;
    console.log(`${ID} looked up: ${shown}`);
    settle(ctx, await judged(LIMIT_MS, readings), readings, shown);
  },
  // deadline: six rounds of twenty claims, each a real snapshot, checkout and check run, on a loaded machine
  900_000);
});
