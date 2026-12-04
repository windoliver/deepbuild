import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { control, COVERED } from '../29/h-d.ts';
import { afterEach, expect, it } from 'vitest';
import {
  allEvents, CLI, Clock, cleanup, DEEP_HOOK, failureOf, heldOf, J, journeysOn, judgedAt, landing, runStarted, Session, settle, shownHeld,
  startHub, stopHub, TASK, WAKE_LINE, world, type Ev, type Hub, type Run,
} from '../965/helpers.ts';

const AC2 = 'AC2 #965.5d7d9dbf';
const PR_TASK = `${TASK}, then open a pull request`;
const LOOP_PROMPT = '/loop keep the cart total right';
const TYPED = 'Does each line round half up?';

type Starter = 'claim' | 'pr' | 'words';
const STARTER: Record<Starter, string> = {
  claim: 'the claim the agent made by deep_claim',
  pr: 'the claim the agent made by gh pr create',
  words: 'the message you typed while the turn ran',
};
const STARTED_BY: Record<Starter, string> = { claim: 'claim', pr: 'claim', words: 'words' };
const LANDS: Record<Starter, number> = { claim: 20_000, pr: 720_000, words: 20_000 };

const REVIEWER_ACCOUNT = 'acct-dh965-0001';

function installReviewer(w: Awaited<ReturnType<typeof world>>): void {
  const bin = join(w.tmp, 'bin');
  mkdirSync(bin, { recursive: true });
  const config = { version: COVERED, model: 'claude-sonnet-5-5', rules: [] };
  const fake = readFileSync(new URL('../1512/fixtures/fake-reviewer.pl', import.meta.url), 'utf8');
  writeFileSync(join(bin, 'claude'), fake.replace('__CONFIG__', Buffer.from(JSON.stringify(config), 'utf8').toString('base64')), { mode: 0o755 });
  const configPath = join(w.root, 'config.json');
  const hubConfig = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) as Record<string, unknown> : {};
  writeFileSync(configPath, `${JSON.stringify({ ...hubConfig, runner: { login_path: `${bin}:/usr/bin:/bin` }, plan: { reserve_pct: 10 } }, null, 2)}\n`);
  mkdirSync(join(w.home, '.claude'), { recursive: true });
  writeFileSync(join(w.home, '.claude', '.credentials.json'), `${JSON.stringify({ claudeAiOauth: { accessToken: `sk-ant-oat01-dh965FAKE${'x'.repeat(40)}`, refreshToken: `sk-ant-ort01-dh965FAKE${'y'.repeat(40)}`, expiresAt: 4102444800000, scopes: ['user:inference'], subscriptionType: 'max' } })}\n`, { mode: 0o600 });
  const claudeJson = join(w.home, '.claude.json');
  const known = existsSync(claudeJson) ? JSON.parse(readFileSync(claudeJson, 'utf8')) as Record<string, unknown> : {};
  writeFileSync(claudeJson, `${JSON.stringify({ ...known, oauthAccount: { accountUuid: REVIEWER_ACCOUNT, emailAddress: 'you@example.test' } })}\n`);
}

afterEach(cleanup, 60_000); // deadline: cleanup stops the hub, the agent and their process groups by PID

async function openedBy(hub: Hub, s: Session, text: string): Promise<string> {
  const ref = (events: readonly Ev[]): string | undefined => {
    const ask = events.find((e) => e.kind === 'user.ask' && e.session === s.id && e.data.text === text);
    const tasks: unknown = ask?.data.tasks;
    const task = Array.isArray(tasks) && tasks.length === 1 ? String(tasks[0]) : undefined;
    return task !== undefined && events.some((e) => e.kind === 'definition.locked' && e.data.task_ref === task) ? task : undefined;
  };
  const found = ref(await settle(hub, (events) => ref(events) !== undefined, 180_000)); // deadline: a loaded machine locks a handed definition within minutes
  if (!found) throw Error(`BLOCKED: the typed ask "${text}" opened no task with a locked definition within 180 s; the hub's stderr ends ${JSON.stringify(hub.stderr().slice(-1200))}`);
  return found;
}

async function opening(ask: string, plant: string | undefined): Promise<Run> {
  for (const [what, path] of [['the deep CLI (npm run build --workspaces)', CLI], ['deep-hook (cargo build --locked -p deep-hook)', DEEP_HOOK]] as const) {
    try { readFileSync(path); } catch { throw Error(`BLOCKED: ${what} is not built at ${path}`); }
  }
  const w = await world();
  const handed = JSON.parse(readFileSync(w.drafts, 'utf8')) as { drafts: { ask?: string }[] };
  if (ask !== TASK) handed.drafts.push(...handed.drafts.filter((d) => d.ask === TASK).map((d) => ({ ...d, ask })));
  writeFileSync(w.drafts, `${JSON.stringify(handed, null, 2)}\n`);
  if (ask === PR_TASK) installReviewer(w);
  const hub = await startHub(w, plant);
  if (ask === PR_TASK) await control(hub, 'windows.report', { agent: 'claude-code', account: REVIEWER_ACCOUNT, rate_limits: { five_hour: { used_percentage: 5, resets_at: Math.round(Date.now() / 1000) + 3 * 3600 } } });
  const clock = new Clock(hub);
  const s = new Session(w, clock);
  await s.start();
  await s.typed(ask);
  const ref = await openedBy(hub, s, ask);
  await s.stop('I will keep the cart total right in a loop.');
  return { w, hub, clock, s, ref };
}

async function loop(starter: Starter, plant?: string): Promise<void> {
  const { hub, clock, s, ref } = await opening(starter === 'pr' ? PR_TASK : TASK, plant);
  try {
    const snaps: Record<string, string | undefined> = {};
    for (let k = 1; k <= 3; k++) {
      await s.scheduled(LOOP_PROMPT);
      if (k === 2 && starter === 'words') s.queue(TYPED);
      await s.editCart(k);
      if (k === 2 && starter === 'claim') await s.deepClaim(ref);
      if (k === 2 && starter === 'pr') await s.prCreate();
      await s.wakeup(60);
      const seen = await s.stop(`Pass ${k}: the cart rounds each line.`);
      const { stop } = await judgedAt(hub, s, k, seen); // deadline: judgedAt waits up to 180 s for the stop's claim and fast-lane run
      snaps[`S${k}`] = stop.snapshot;
      if (k === 2) {
        expect(seen.block, `stop 2: its reply ends the turn, sending nothing back`).toBeUndefined();
        const events = await runStarted(hub, stop.snapshot, LANDS[starter]); // deadline: the journey starts once the stop's fast lane ends, the pull request's review within its 600 s budget
        expect(journeysOn(events, stop.snapshot).map((e) => String(e.data.lane)), `stop 2: ${STARTER[starter]} in the loop's second turn starts the journey at that turn's green stop, on S2, once its fast lane ends (waited ${LANDS[starter] / 1000} s)`).toEqual(['slow']);
        expect(heldOf(events, J, snaps.S1)?.started_by, `stop 2: the held place of S1 is started by ${STARTER[starter]}: ${shownHeld(events)}`).toBe(STARTED_BY[starter]);
      } else {
        await landing(); // deadline: 6 s for a run a wrong program starts at this stop to reach the record
        const events = await allEvents(hub);
        expect(journeysOn(events, stop.snapshot).map((e) => String(e.data.lane)), `stop ${k}: a loop's turn with no claim and none of your words holds the journey on S${k}`).toEqual([]);
        expect(seen.line, `stop ${k}: its line names the journey held for the loop's wake-up`).toContain(WAKE_LINE);
        if (k === 3) {
          expect(heldOf(events, J, stop.snapshot)?.started_at, `stop 3: the third turn's stop holds again, its place unstarted: ${shownHeld(events)}`).toBeNull();
          expect(journeysOn(events, snaps.S1), 'stop 3: no journey ever ran on S1, whose place S2 took').toEqual([]);
        }
      }
      if (k < 3) await clock.pass(seen.at + 55_000 - clock.now()); // deadline: the next wake-up comes 5 s before its 60 s due time, on the hub's clock
    }
  } finally {
    await stopHub(hub);
  }
}

it(`${AC2}: a /loop turn that calls deep_claim starts the journey on its snapshot at its green stop, and the third turn's stop holds again`, async () => {
  await loop('claim');
}, 600_000); // deadline: three judged stops at up to 180 s each on a loaded machine

it(`${AC2} (twin): with your typed ask naming a pull request, a /loop turn that runs gh pr create starts the journey on its snapshot at its green stop, and the third turn's stop holds again`, async () => {
  await loop('pr');
}, 1_500_000); // deadline: three judged stops at up to 180 s each, and the pull request's review up to its 600 s budget

it(`${AC2} (twin): a message you type while the second /loop turn runs, with no claim, makes that turn's green stop start the journey`, async () => {
  await loop('words');
}, 600_000); // deadline: three judged stops at up to 180 s each on a loaded machine

it(`${AC2} (wrong program): a runner that holds a claim's stop for the loop (DEEP_HUB_PLANT=holds-claim-stop-for-loop) fails, naming the claim`, async () => {
  const failure = await failureOf(() => loop('claim', 'holds-claim-stop-for-loop'));
  expect(failure, 'a runner that holds the deep_claim stop for the loop must fail').toContain('stop 2');
  expect(failure, 'its failure names the claim').toContain('deep_claim');
}, 600_000); // deadline: three judged stops at up to 180 s each on a loaded machine

it(`${AC2} (wrong program): a runner that counts your words only when they start a turn (DEEP_HUB_PLANT=words-only-at-turn-start) fails, naming the stop`, async () => {
  const failure = await failureOf(() => loop('words', 'words-only-at-turn-start'));
  expect(failure, 'a runner that misses the message typed mid-turn must fail, naming the stop').toContain('stop 2');
}, 600_000); // deadline: three judged stops at up to 180 s each on a loaded machine
