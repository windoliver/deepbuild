import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { control, REPO } from '../29/h-d.ts';
import { iso, issueOf, MIN, must, rowsOf, waitUntil, World, type Ev, type Line, type Ran } from '../1332/helpers.ts';

export { iso, MIN, must, waitUntil, World, type Ev, type Ran };
export { mustFail, shown } from '../1332/helpers.ts';

export const CRITERION = {
  1: "#5168.85241b4a With the bound at 5 min and a planted claim that has waited 6 min, a pass of the work run starts no attempt and records the state word naming the queue. Once that claim's checks end, the next pass starts one",
  2: '#5168.77029cf1 A planted work run that starts an attempt past the bound fails, naming the claim and its age',
  4: "#5168.74a7bb64 A claim whose checks all carry adds nothing to the queue's age",
} as const;

export const BOUND_MIN = 5;
export const WAITED_MIN = 6;
export const RUN_ISSUE = 100;
export const PLANTED_ISSUE = 101;
export const PLANT = 'starts-past-check-queue';
export const SCOPE = `work through #${RUN_ISSUE} with Claude Code, with claims waiting at most ${BOUND_MIN} min for checks`;
const SLOT_WAIT = 'a check slot';
const STATE_WORDS = ['queued', 'working', 'says done', 'PASS', 'sent back', 'BLOCKED', 'INVALID', 'INCONCLUSIVE', 'needs you', 'stale', 'finished', 'closed', 'closed before the gate'];

export interface Seen { events: Ev[]; shown: Ran }

export async function openShop(plant?: string): Promise<World> {
  const built = (program: string): boolean => ['release', 'debug'].some((build) => existsSync(join(REPO, 'target', build, program)));
  if (!built('deep-evidence')) throw Error('BLOCKED: deep-evidence (cargo build --locked -p deep-evidence) is not built under target/, so the hub would withhold prompt text and lock no definition');
  if (!built('deep-js-list')) throw Error('BLOCKED: deep-js-list (cargo build --locked -p deep-js-list) is not built under target/, so every check run would end missing');
  const w = await World.open({
    issues: [{}, {}],
    plan: { [RUN_ISSUE]: { launches: ['gated'] } },
    prs: [{ issue: PLANTED_ISSUE, branch: `shop-${PLANTED_ISSUE}`, files: { [`src/i${PLANTED_ISSUE}.txt`]: `done ${PLANTED_ISSUE}\n` } }],
    ...(plant ? { plant } : {}),
  });
  const shopEnv = w.env.bind(w);
  w.env = () => ({ ...shopEnv(), DEEP_HUB_TEST_CORES: '4', DEEP_HUB_TEST_CLOCK_STEPS: '1', DEEP_HUB_TEST_RUN: '1' });
  const config = join(w.root, 'config.json');
  writeFileSync(config, `${JSON.stringify({ ...JSON.parse(readFileSync(config, 'utf8')) as Line, audit: { rate: 0 } }, null, 2)}\n`);
  await w.restartHub();
  return w;
}

export async function holdBothCheckSlots(w: World): Promise<() => void> {
  const folders = ['slot-a', 'slot-b'].map((name) => join(w.tmp, name));
  for (const folder of folders) {
    mkdirSync(folder, { recursive: true });
    await control(w.hub, 'test.run', { check: 'holds-a-slot', claim: 'claim:01SLOTHOLDER', commit: 'f'.repeat(40), argv: ['/bin/sh', '-c', 'while [ ! -f end ]; do sleep 0.2; done'], cwd: folder, lane: 'fast' });
  }
  return () => { for (const folder of folders) writeFileSync(join(folder, 'end'), ''); };
}

export function judgeOpenPulls(w: World): Promise<Ran> {
  return w.deep(['land', 'judge', '--repo', w.checkout, '--json'], { timeoutMs: 40 * MIN });
}

export async function moveMainByAnEmptyCommit(w: World): Promise<void> {
  await w.git(w.work, 'checkout', '-q', 'main');
  await w.git(w.work, 'commit', '-q', '--allow-empty', '-m', 'Move main');
  await w.git(w.work, 'push', '-q', 'origin', 'main');
}

export async function stepHubClock(w: World, ms: number): Promise<void> {
  await control(w.hub, 'test.clock', { advance_ms: ms });
}

export async function approveRun(w: World): Promise<{ ask: string; approval: Ev }> {
  return w.approve(await w.run(SCOPE));
}

export function waitingSince(events: readonly Ev[], claim: string, beforePos = Infinity): number | undefined {
  const newest = new Map<string, Ev>();
  for (const e of events) if (e.log_pos < beforePos && e.kind === 'check.held' && e.data.claim === claim && e.data.reason === SLOT_WAIT) newest.set(`${e.data.check}\0${e.data.snapshot}`, e);
  const waiting = [...newest.values()].filter((e) => e.data.started_at === null && e.data.replaced_by === null);
  return waiting.length ? Math.min(...waiting.map((e) => Number(e.data.held_at))) : undefined;
}

export async function claimWaitingForASlot(w: World): Promise<string> {
  const held = await waitUntil(async () => (await w.events()).find((e) => e.kind === 'check.held' && e.data.reason === SLOT_WAIT && e.data.started_at === null), 5 * MIN);
  if (!held) throw Error(`BLOCKED: no claim of #${PLANTED_ISSUE}'s landing judgement waited for a check slot within 5 min, with both slots held`);
  return String(held.data.claim);
}

export const startsOf = (events: readonly Ev[], ask: string): Ev[] => events.filter((e) => e.kind === 'start.started' && e.data.ask === ask);
export const claimsOn = (events: readonly Ev[], taskRef: unknown): string[] => events.filter((e) => e.kind === 'claim.made' && e.data.task_ref === taskRef).map((e) => `claim:${e.id}`);
export const runsFor = (events: readonly Ev[], claim: string): Ev[] => events.filter((e) => e.kind === 'run.started' && e.data.claim === claim);
export const judgedPass = (ran: Ran): boolean => ran.code === 0 && Array.isArray(ran.json?.held) && ran.json.held.length === 0 && Array.isArray(ran.json?.sent_back) && ran.json.sent_back.length === 0;

export function newestState(events: readonly Ev[], ask: string, issue: number): Line | undefined {
  return events.filter((e) => e.kind === 'work.state' && e.data.ask === ask && issueOf(e.data) === issue).at(-1)?.data;
}

export function namesTheQueue(row: Line | undefined): boolean {
  return [row?.waits_on, row?.why].some((text) => typeof text === 'string' && /\bchecks?\b/i.test(text) && /\b(?:queue|queued|wait|waits|waited|waiting)\b/i.test(text));
}

export async function readFirstPasses(w: World, ask: string): Promise<Seen> {
  await waitUntil(async () => {
    const events = await w.events();
    return startsOf(events, ask).length > 0 || namesTheQueue(newestState(events, ask, RUN_ISSUE));
  }, 3 * MIN);
  return { events: await w.events(), shown: (await w.show()).ran };
}

export function runShown(shown: Ran, ask: string): Line | undefined {
  const runs: unknown = shown.json?.runs;
  return Array.isArray(runs) ? (runs as Line[]).find((r) => r?.ask === ask) : undefined;
}

export function startedPastTheBound(events: readonly Ev[], ask: string, claim: string): { issue: number | undefined; at: number; waited: number } | undefined {
  for (const start of startsOf(events, ask)) {
    const since = waitingSince(events, claim, start.log_pos);
    if (since !== undefined && start.ts - since > BOUND_MIN * MIN) return { issue: issueOf(start.data), at: start.ts, waited: start.ts - since };
  }
  return undefined;
}

export function judgeWaitingPass(seen: Seen, ask: string, claim: string): void {
  const early = startedPastTheBound(seen.events, ask, claim);
  must(early === undefined, `#${early?.issue}'s attempt started at ${iso(early?.at)} while ${claim} had waited ${Math.floor((early?.waited ?? 0) / MIN)} min for checks, past the ${BOUND_MIN} min bound`);
  const recorded = newestState(seen.events, ask, RUN_ISSUE);
  must(recorded !== undefined && STATE_WORDS.includes(String(recorded.word)) && namesTheQueue(recorded),
    `while ${claim} had waited over ${BOUND_MIN} min for checks, #${RUN_ISSUE}'s newest work.state is ${JSON.stringify(recorded ?? null)}: it needs a word the record allows (${STATE_WORDS.join(', ')}) and a waits_on or why naming the check queue`);
  const row = rowsOf(runShown(seen.shown, ask)).get(RUN_ISSUE);
  const shownRow = row ? JSON.parse(row.text) as Line : undefined;
  must(shownRow?.word === recorded.word && namesTheQueue(shownRow),
    `deep work show --json's row for #${RUN_ISSUE} in ${ask} is ${row?.text ?? 'missing'}; it must say the record's word "${String(recorded.word)}" and name the check queue in its waits_on or why`);
}

export function judgeBound(approval: Ev): void {
  const found: string[] = [];
  const walk = (value: unknown, path: string): void => {
    if (!value || typeof value !== 'object') return;
    for (const [key, x] of Object.entries(value as Line)) {
      if (/check|queue|wait|bound/i.test(key) && [BOUND_MIN * MIN, BOUND_MIN * 60, BOUND_MIN].includes(x as number)) found.push(`${path}${key}`);
      walk(x, `${path}${key}.`);
    }
  };
  walk(approval.data, '');
  must(found.length > 0, `start.approval for ${String(approval.data.ask)} holds no ${BOUND_MIN} min bound on claims waiting for checks under a key naming check, queue, wait or bound, in ms, s or min: ${JSON.stringify(approval.data)}`);
}

export async function checksEnded(w: World, claim: string): Promise<Ev | undefined> {
  return waitUntil(async () => {
    const events = await w.events();
    const runs = new Set(runsFor(events, claim).map((e) => String(e.data.run)));
    return events.find((e) => e.kind === 'run.finished' && runs.has(String(e.data.run)));
  }, 5 * MIN);
}

export function judgeCarriedClaim(seen: Seen, ask: string, claim: string, carriedFor: string): void {
  const since = waitingSince(seen.events, claim);
  const world = `${since === undefined ? `${claim} waits for no check slot` : `${claim} waits for a check slot since ${iso(since)}`}, and its only check's key carried for ${carriedFor} with no run of its own`;
  const run = runShown(seen.shown, ask);
  const queue: unknown = run?.queue;
  must(queue !== null && typeof queue === 'object', `deep work show --json gives the run ${ask} no queue reading { claims, oldest_ms, claim } while ${world}: ${JSON.stringify(run ?? seen.shown.json).slice(0, 1500)}`);
  const reading = queue as Line;
  must(reading.claim !== claim && (reading.oldest_ms === null || reading.oldest_ms === 0), `the run's queue reading ${JSON.stringify(reading)} counts ${claim} in its age though ${world}`);
  must(startsOf(seen.events, ask).length > 0, `the run started no attempt on #${RUN_ISSUE} though ${world}: #${RUN_ISSUE}'s newest work.state is ${JSON.stringify(newestState(seen.events, ask, RUN_ISSUE) ?? null)}`);
}
