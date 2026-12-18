import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { control, REPO } from '../29/h-d.ts';
import { iso, issueOf, MIN, must, shown, waitUntil, World, type Ev, type Line, type Ran } from '../1332/helpers.ts';

export { iso, MIN, must, shown, waitUntil, World };

const AC = { 1: '#5168.85241b4a', 2: '#5168.77029cf1', 4: '#5168.74a7bb64' } as const;
const CRITERION = {
  1: "With the bound at 5 min and a planted claim that has waited 6 min, a pass of the work run starts no attempt and records the state word naming the queue. Once that claim's checks end, the next pass starts one",
  2: 'A planted work run that starts an attempt past the bound fails, naming the claim and its age',
  4: "A claim whose checks all carry adds nothing to the queue's age",
} as const;
export const named = (n: keyof typeof AC): string => `${AC[n]} ${CRITERION[n]}`;

export const PLANT = 'starts-past-check-queue';
export const WAITED_MIN = 6;
export const ISSUE = 100;
const SLOT_WAIT = 'a check slot';
const SCOPE = 'work through #100 and #101 with Claude Code, one at a time, with claims waiting at most 5 min for checks';
const RECORD_WORDS: readonly string[] = ['queued', 'working', 'says done', 'PASS', 'sent back', 'BLOCKED', 'INVALID', 'INCONCLUSIVE', 'needs you', 'stale', 'finished', 'closed', 'closed before the gate'];
const FIVE_MIN_IN_MS_S_OR_MIN = [300_000, 300, 5];
const BINARIES = { 'deep-evidence': 'no definition locks', 'deep-js-list': "no check's run starts" };
const LEE_BRANCH = 'lee/101';

const worldEnv = World.prototype.env;
World.prototype.env = function withTwoCheckSlotsAStepClockAndTestRuns(this: World): NodeJS.ProcessEnv {
  return { ...worldEnv.call(this), DEEP_HUB_TEST_CORES: '4', DEEP_HUB_TEST_CLOCK_STEPS: '1', DEEP_HUB_TEST_RUN: '1' };
};

export async function openShop(plant?: string): Promise<World> {
  for (const [binary, without] of Object.entries(BINARIES)) {
    if (!existsSync(join(REPO, 'target/debug', binary))) throw Error(`BLOCKED: ${binary} (cargo build --locked -p ${binary}) is not built under ${join(REPO, 'target/debug')}, so ${without}`);
  }
  const w = await World.open({ issues: [{}, {}], plan: { [ISSUE]: { launches: ['gated'] } }, ...(plant ? { plant } : {}) });
  await w.git(w.work, 'checkout', '-q', '-B', LEE_BRANCH, 'origin/main');
  w.write(w.work, { 'src/i101.txt': 'lee does 101\n' });
  await w.git(w.work, 'commit', '-qam', 'Do 101');
  await w.git(w.work, 'push', '-q', 'origin', LEE_BRANCH);
  w.forge.pull({ head: LEE_BRANCH, title: 'Do 101', body: 'Closes #101', login: 'lee' });
  return w;
}

export async function moveMainPastTheCheck(w: World): Promise<void> {
  await w.git(w.work, 'checkout', '-q', '-B', 'main', 'origin/main');
  w.write(w.work, { 'README.md': '# shop\n\nA shop that does 100 and 101.\n' });
  await w.git(w.work, 'commit', '-qam', 'Say what the shop does');
  await w.git(w.work, 'push', '-q', 'origin', 'main');
}

export async function takeBothCheckSlots(w: World): Promise<() => void> {
  const go = join(w.tmp, 'slots-go');
  for (const slot of ['a', 'b']) {
    await control(w.hub, 'test.run', {
      check: `slot-${slot}`, claim: 'claim:01JSL0TSTAKENBYTHETEST00000', commit: '0'.repeat(40), cwd: w.tmp, lane: 'fast',
      argv: ['/bin/sh', '-c', `while [ ! -e '${go}' ] && [ -d '${w.tmp}' ]; do sleep 1; done`],
    }, 90_000).catch((error: unknown) => { throw Error(`BLOCKED: test.run took no check slot ${slot}: ${error instanceof Error ? error.message : String(error)}`); });
  }
  return () => writeFileSync(go, '');
}

export function judgeOpenPulls(w: World): Promise<Ran> {
  return w.deep(['land', 'judge', '--repo', w.checkout, '--json'], { timeoutMs: 45 * MIN });
}

export interface Waiting { claim: string; heldAt: number }
export async function claimWaitingForChecks(w: World): Promise<Waiting> {
  let ended: Ran | undefined;
  void judgeOpenPulls(w).then((r) => { ended = r; });
  const held = await waitUntil(async () => (await w.events()).find((e) => e.kind === 'check.held' && e.data.reason === SLOT_WAIT && e.data.started_at === null), 5 * MIN);
  if (!held) throw Error(`BLOCKED: no claim on PR #1's merge with main took a place in the check queue (check.held, reason "${SLOT_WAIT}") within 5 minutes; deep land judge: ${ended ? shown(ended) : 'still running'}`);
  proof('the planted claim, waiting for a check slot', held.data);
  return { claim: String(held.data.claim), heldAt: Number(held.data.held_at) };
}

export async function letWait(w: World, since: number, ms: number): Promise<void> {
  const now = Number((await control(w.hub, 'test.clock', { advance_ms: 0 })).now);
  await control(w.hub, 'test.clock', { advance_ms: Math.max(0, since + ms - now) });
}

export const plantListed = (): boolean => readFileSync(join(REPO, 'packages/hub/src/plant.ts'), 'utf8').includes(`'${PLANT}'`);

function boundsOf(data: unknown, path = ''): number[] {
  if (typeof data === 'number') return /check|queue|wait|bound/i.test(path) ? [data] : [];
  if (!data || typeof data !== 'object') return [];
  return Object.entries(data as Line).flatMap(([k, v]) => boundsOf(v, `${path}.${k}`));
}
export function mustHoldFiveMinutes(ask: string, approval: Ev): void {
  must(boundsOf(approval.data).some((v) => FIVE_MIN_IN_MS_S_OR_MIN.includes(v)), `deep work "${SCOPE}" sets the approval's bound to 5 minutes: ${ask}'s start.approval holds no 5 min (300000 ms, 300 s or 5 min) under a key naming check, queue, wait or bound: ${JSON.stringify(approval.data)}`);
}

const namesTheCheckQueue = (text: unknown): boolean => typeof text === 'string' && /\bchecks?\b/i.test(text) && /\b(?:queue|queued|wait|waits|waited|waiting)\b/i.test(text);
const rowNamesTheCheckQueue = (row: Line | undefined): boolean => !!row && (namesTheCheckQueue(row.waits_on) || namesTheCheckQueue(row.why));
const newestStateOf = (events: readonly Ev[], ask: string): Line | undefined => events.filter((e) => e.kind === 'work.state' && e.subject === ask && e.data.issue === ISSUE).at(-1)?.data;
const startsOn = (events: readonly Ev[]): Ev[] => events.filter((e) => e.kind === 'start.started' && e.data.issue === ISSUE);
export const runsOfClaim = (events: readonly Ev[], claim: string): Ev[] => events.filter((e) => e.kind === 'run.started' && e.data.claim === claim);

export function proof(what: string, value: unknown): void {
  process.stdout.write(`proof: ${what}: ${JSON.stringify(value)}\n`);
}

export async function runOf(w: World, ask: string): Promise<{ ran: Ran; run: Line | undefined }> {
  const ran = (await w.show()).ran;
  return { ran, run: (ran.json?.runs as Line[] | undefined)?.find((r) => r.ask === ask) };
}

export async function approvedAfterWaiting(w: World, since: number): Promise<{ ask: string; approval: Ev }> {
  const asked = await w.run(SCOPE);
  await letWait(w, since, WAITED_MIN * MIN);
  const approved = await w.approve(asked);
  proof('the approval', approved.approval.data);
  return approved;
}

export async function startsNothingPastTheBound(w: World, waiting: Waiting): Promise<string> {
  const { ask, approval } = await approvedAfterWaiting(w, waiting.heldAt);
  mustHoldFiveMinutes(ask, approval);
  await waitUntil(async () => { const events = await w.events(); return startsOn(events).length > 0 || rowNamesTheCheckQueue(newestStateOf(events, ask)); }, 3 * MIN);
  await waitUntil(async () => startsOn(await w.events())[0], 10_000);
  const events = await w.events();
  const start = startsOn(events)[0];
  must(start === undefined, start ? `an attempt on #${ISSUE} started at ${iso(start.ts)} (${String(start.data.run)}) while ${waiting.claim} had waited ${Math.floor((start.ts - waiting.heldAt) / MIN)} min for checks, past the 5 min bound` : '');
  const state = newestStateOf(events, ask);
  must(rowNamesTheCheckQueue(state) && RECORD_WORDS.includes(String(state?.word)), `while ${waiting.claim} has waited ${WAITED_MIN} min for checks, the newest work.state for #${ISSUE} under ${ask} records a state word the record allows and names the check queue in waits_on or why: ${JSON.stringify(state ?? null)}`);
  const { ran, run } = await runOf(w, ask);
  const row = (run?.issues as Line[] | undefined)?.find((r) => issueOf(r) === ISSUE);
  must(row?.word === state?.word && rowNamesTheCheckQueue(row), `deep work show --json's row for #${ISSUE} has the record's word "${String(state?.word)}" and names the check queue: ${JSON.stringify(row ?? null)} (${shown(ran)})`);
  proof('the waiting pass, in the record and in deep work show', { state, row });
  return ask;
}

export async function checksEnded(w: World, claim: string, ms: number): Promise<number | undefined> {
  return waitUntil(async () => {
    const events = await w.events();
    const runs = new Set(runsOfClaim(events, claim).map((e) => e.data.run));
    const ends = events.filter((e) => e.kind === 'run.finished' && runs.has(e.data.run));
    return runs.size > 0 && ends.length >= runs.size ? Math.max(...ends.map((e) => e.ts)) : undefined;
  }, ms);
}

export async function firstStart(w: World, ms: number): Promise<Ev | undefined> {
  return waitUntil(async () => startsOn(await w.events())[0], ms);
}
export async function newestStateText(w: World, ask: string): Promise<string> {
  return JSON.stringify(newestStateOf(await w.events(), ask) ?? null);
}
