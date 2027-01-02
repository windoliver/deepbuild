import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { expect } from 'vitest';
import { answer, control } from '../29/h-d.ts';
import {
  allEvents, CLI, Clock, DEEP_HOOK, heldOf, J, journeysOn, parseLine, runsOf, runStarted, SECOND, Session, settle, shownHeld, shownRun, startHub, UNIT, world,
  type Ev, type Hub, type World,
} from '../965/helpers.ts';

const SPEC = '.deepbuild/done.yaml';
const DRAFTED_SPEC = 'claims:\n  done:\n    checks: [lint]\nchecks:\n  lint: { type: command, run: "node --check src/cart.ts" }\n';
const LOOP_PROMPT = '/loop keep the cart total right';
const LAST_WORDS = 'The cart rounds each line to cents.';
const OPENING_WORDS = 'I will keep the cart total right in a loop.';
const WAKE_UP_S = 60;
const SETUP_MS = 180_000;
const START_MS = 45_000;

export interface Loop { hub: Hub; s: Session; clock: Clock; ref: string; dueAt: number }

const blocked = (why: string): Error => Error(`BLOCKED: ${why}`);

function commitAll(w: World, message: string): string {
  const git = (...args: string[]): string => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: w.repo, encoding: 'utf8', env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: w.tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' },
  }).trim();
  git('add', '-A');
  git('commit', '-q', '-m', message);
  return git('rev-parse', 'HEAD');
}

function handDefinitionFor(w: World, ask: string): void {
  const handed = JSON.parse(readFileSync(w.drafts, 'utf8')) as { drafts: { ask?: string }[] };
  writeFileSync(w.drafts, JSON.stringify({ drafts: handed.drafts.map((draft) => ({ ...draft, ask })) }));
}

async function approveChecks(w: World, hub: Hub): Promise<void> {
  const words = `stop checking lint in ${basename(w.repo)}`;
  const proposed = await control(hub, 'box.say', { words, repo: w.repo }, SETUP_MS).catch((error: Error): never => {
    throw blocked(`the box must take "${words}" as a change you approve: ${error.message}`);
  });
  const isCard = (e: Ev): boolean => e.kind === 'ask.created' && `ask:${e.id}` === proposed.ask;
  const card = (await settle(hub, (events) => events.some(isCard))).find(isCard);
  if (!card) throw blocked(`"${words}" must come back as an ask in the record: ${JSON.stringify(proposed).slice(0, 600)}`);
  const answered = await answer(w, card, 'apply');
  if (answered.code !== 0) throw blocked(`your answer must approve the repo's checks: exit ${answered.code}, ${answered.stderr.slice(0, 600)}`);
  const applied = (): boolean => !/checks:\s*\[[^\]]*\blint\b/.test(readFileSync(join(w.repo, SPEC), 'utf8'));
  await settle(hub, applied, SETUP_MS);
  if (!applied()) throw blocked(`the checks you approved must be written to ${SPEC}`);
}

async function lockedTask(hub: Hub, s: Session, ask: string): Promise<string> {
  const refIn = (events: readonly Ev[]): string | undefined => {
    const typed = events.find((e) => e.kind === 'user.ask' && e.session === s.id && e.data.text === ask);
    const refs: unknown[] = Array.isArray(typed?.data.tasks) ? typed.data.tasks : [];
    return refs.map(String).find((ref) => events.some((e) => e.kind === 'definition.locked' && e.data.task_ref === ref));
  };
  const ref = refIn(await settle(hub, (events) => refIn(events) !== undefined, SETUP_MS));
  if (!ref) throw blocked(`the typed ask "${ask}" must open a task whose definition locks: ${hub.stderr().slice(-1200)}`);
  return ref;
}

async function endOpeningTurn(s: Session): Promise<void> {
  const first = await s.stop(OPENING_WORDS);
  if (first.block === undefined) return;
  const second = await s.hook('Stop', { stop_hook_active: true, last_assistant_message: OPENING_WORDS });
  if (second.code !== 0 || parseLine(second.stdout)?.decision === 'block') throw blocked(`the turn you typed must end before the loop's first wake-up: ${second.stdout.slice(0, 600)}`);
}

export async function openLoop(ask: string, plant?: string): Promise<Loop> {
  for (const built of [CLI, DEEP_HOOK]) if (!existsSync(built)) throw blocked(`${basename(built)} must be built`);
  const made = await world();
  handDefinitionFor(made, ask);
  writeFileSync(join(made.repo, SPEC), DRAFTED_SPEC);
  commitAll(made, 'Draft the checks');
  const hub = await startHub(made, plant);
  await approveChecks(made, hub);
  const w = { ...made, base: commitAll(made, 'Commit the approved checks') };
  const clock = new Clock(hub);
  const s = new Session(w, clock);
  await s.start();
  await s.typed(ask);
  const ref = await lockedTask(hub, s, ask);
  await endOpeningTurn(s);
  return { hub, s, clock, ref, dueAt: clock.now() };
}

function greenSnapshot(events: readonly Ev[], after: number): string | undefined {
  const held = events.find((e) => e.kind === 'stop.held' && e.log_pos > after && typeof e.data.claim === 'string');
  const unit = held && runsOf(events, UNIT).find((e) => e.data.claim === held.data.claim);
  const green = unit && events.some((e) => e.kind === 'run.finished' && e.data.run === unit.data.run && e.data.outcome === 'passed');
  return green ? String(unit.data.commit) : undefined;
}

export async function loopTurn(l: Loop, k: number, inTheTurn: () => void | Promise<void> = () => undefined): Promise<string> {
  await l.clock.pass(l.dueAt - SECOND - l.clock.now());
  await l.s.scheduled(LOOP_PROMPT);
  await l.s.editCart(k);
  await inTheTurn();
  await l.s.wakeup(WAKE_UP_S);
  l.dueAt = l.clock.now() + WAKE_UP_S * SECOND;
  const after = (await allEvents(l.hub)).at(-1)?.log_pos ?? 0;
  const seen = await l.s.stop(LAST_WORDS);
  if (seen.ran.code !== 0 || seen.block !== undefined) throw blocked(`stop ${k} must be a green stop whose reply ends the turn: exit ${seen.ran.code}, ${seen.block ?? seen.ran.stderr.slice(0, 600)}`);
  const snapshot = greenSnapshot(await settle(l.hub, (events) => greenSnapshot(events, after) !== undefined, SETUP_MS), after);
  if (!snapshot) throw blocked(`stop ${k} must be held for its fast-lane check, which passes on the stop's snapshot: its hook said ${seen.ran.stdout.slice(0, 600) || 'nothing'}; ${l.hub.stderr().slice(-1200)}`);
  return snapshot;
}

export async function expectHeldForTheLoop(l: Loop, k: number, snapshot: string): Promise<void> {
  const events = await settle(l.hub, (all) => heldOf(all, J, snapshot) !== undefined || journeysOn(all, snapshot).length > 0);
  expect(journeysOn(events, snapshot).map((run) => shownRun(run)), `stop ${k}: the loop's next wake-up is due in ${WAKE_UP_S} s, so no journey starts on its snapshot`).toEqual([]);
  expect(heldOf(events, J, snapshot), `stop ${k}: its journey is held for the loop's wake-up; the held places are ${shownHeld(events)}`)
    .toMatchObject({ reason: expect.stringMatching(/wake-?up/i) as string, started_at: null, started_by: null, replaced_by: null });
}

export async function expectOnlyJourneyOn(l: Loop, snapshot: string, why: string): Promise<void> {
  const events = await runStarted(l.hub, snapshot, START_MS);
  expect(runsOf(events, J).map((run) => String(run.data.commit)), `${why}; the held places are ${shownHeld(events)}`).toEqual([snapshot]);
}

export async function requireTypedMidTurn(l: Loop, words: string): Promise<void> {
  const isTyped = (e: Ev): boolean => e.kind === 'user.ask' && e.session === l.s.id && e.data.text === words && e.data.from === 'person';
  if (!(await settle(l.hub, (events) => events.some(isTyped))).some(isTyped)) throw blocked(`the record must hold the message you typed while the turn ran: "${words}"`);
}
