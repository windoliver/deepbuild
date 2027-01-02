import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CLI, Clock, DEEP_HOOK, heldOf, J, journeysOn, judgedAt, opened, Session, settle, SOAK, startHub, stopHub, TASK, UNIT, world,
  type Ev, type Hub, type StopSeen, type World,
} from '../965/helpers.ts';

export const LOOP_PROMPT = '/loop keep the cart total right';
const SHORT_RUN_MS = 3000;

export interface Looping { hub: Hub; clock: Clock; s: Session }
export interface GreenStop { snapshot: string; seen: StopSeen; fastEnded: Ev; held: Ev | undefined }

const blocked = (hub: Hub, what: string): Error => Error(`BLOCKED: ${what}; the hub's stderr ends ${JSON.stringify(hub.stderr().slice(-1200))}`);

const finishOf = (events: readonly Ev[], run: Ev | undefined): Ev | undefined =>
  run && events.find((e) => e.kind === 'run.finished' && e.data.run === run.data.run);

export const finishOn = (events: readonly Ev[], check: string, snapshot: string): Ev | undefined =>
  finishOf(events, journeysOn(events, snapshot, check)[0]);

function commitChecksThatReadTheCart(w: World, checks: readonly string[]): World {
  for (const check of checks) {
    writeFileSync(join(w.repo, check.replace(/\.sh$/, '.test.mjs')), [
      `import assert from 'node:assert/strict';`,
      `import { readFileSync } from 'node:fs';`,
      `import { test } from 'node:test';`,
      `test('${check}', async () => {`,
      `  assert.match(readFileSync('src/cart.ts', 'utf8'), /export function total/);`,
      `  await new Promise((done) => setTimeout(done, ${check === UNIT ? 2000 : SHORT_RUN_MS}));`,
      `});`,
      '',
    ].join('\n'));
  }
  const git = (...args: string[]): string => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: w.repo, encoding: 'utf8', env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: w.tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' },
  }).trim();
  git('add', '-A');
  git('commit', '-qm', 'the checks read the cart');
  return { ...w, base: git('rev-parse', 'HEAD') };
}

export async function greenStop(l: Looping, nth: number, words: string): Promise<GreenStop> {
  const seen = await l.s.stop(words);
  if (seen.block !== undefined) throw blocked(l.hub, `the stop "${words}" was sent back, so its reply didn't end the turn: ${seen.block}`);
  const { stop } = await judgedAt(l.hub, l.s, nth, seen);
  const snapshot = String(stop.snapshot);
  const events = await settle(l.hub, (e) => finishOn(e, UNIT, snapshot) !== undefined, 60_000);
  const fastEnded = finishOn(events, UNIT, snapshot);
  const lane = journeysOn(events, snapshot, UNIT)[0]?.data.lane;
  if (lane !== 'fast' || fastEnded?.data.outcome !== 'passed') throw blocked(l.hub, `the stop "${words}" wasn't green in the fast lane: ${UNIT} ran in the ${String(lane)} lane and ended ${String(fastEnded?.data.outcome)}`);
  return { snapshot, seen, fastEnded, held: stop.held };
}

export async function journeyStartedOrHeld(hub: Hub, snapshot: string, reason?: string): Promise<Ev[]> {
  const events = await settle(hub, (e) => journeysOn(e, snapshot).length > 0 || (reason !== undefined && String(heldOf(e, J, snapshot)?.reason).includes(reason)), 60_000);
  if (journeysOn(events, snapshot).length === 0 && hub.stderr().includes(`(${J}) waits for memory`)) throw blocked(hub, 'the machine has no memory free for the journey');
  return events;
}

export async function inALoopWithYourWordsSpent(slow: readonly string[], plant: string | undefined, body: (l: Looping) => Promise<void>): Promise<void> {
  for (const [what, path] of [['the deep CLI', CLI], ['deep-hook', DEEP_HOOK]] as const) {
    try { readFileSync(path); } catch { throw Error(`BLOCKED: ${what} is not built at ${path}`); }
  }
  const w = commitChecksThatReadTheCart(await world(slow.includes(SOAK) ? { soak: true } : {}), [UNIT, ...slow]);
  const hub = await startHub(w, plant);
  try {
    const clock = new Clock(hub);
    const l: Looping = { hub, clock, s: new Session(w, clock) };
    await l.s.start();
    await l.s.typed(TASK);
    await opened(hub, l.s);
    await l.s.editCart(0);
    const first = await greenStop(l, 1, 'The cart total rounds each line to cents.');
    const passed = (events: readonly Ev[]): boolean => slow.every((check) => finishOn(events, check, first.snapshot)?.data.outcome === 'passed');
    if (!passed(await settle(hub, passed, 180_000))) throw blocked(hub, `the turn you opened ended green, but its slow checks (${slow.join(', ')}) didn't all start and pass within 180 s, so your words still wait for a green stop or a slot is still taken`);
    await body(l);
  } finally {
    await stopHub(hub);
  }
}
