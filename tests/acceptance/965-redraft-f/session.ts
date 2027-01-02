import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { expect } from 'vitest';
import { childEnv, control, lastPos, NODE, run, shown } from '../29/h-d.ts';
import {
  CART, CLI, Clock, heldOf, J, journeysOn, MINUTE, runsOf, runStarted, Session, settle, startHub, TASK, UNIT, WAKE_LINE, world,
  type Ev, type Hub, type World,
} from '../965/helpers.ts';

export const AC2 = 'AC2 #965.5d7d9dbf';
export const TEST_MS = 900_000;
export const ASK_WITH_PR = `${TASK} and open a PR`;
export const MESSAGE = 'why do you round each line before adding them up?';

const SPEC = '.deepbuild/done.yaml';
const DRAFTED_SPEC = ['claims:', '  done:', '    checks: [lint]', 'checks:', '  lint: { type: command, run: "node --test" }', ''].join('\n');
const APPROVAL_MS = 120_000;
const RECORDED_MS = 60_000;
const LOCKED_MS = 180_000;
const OPENING_WORDS = ['I will keep the cart total right in a loop.', 'Nothing keeps me from it. The loop does the work from its next wake-up.'];

export type Claim = 'deep_claim' | 'gh pr create';
export interface Loop { w: World; hub: Hub; clock: Clock; s: Session; ref: string; stops: Stop[] }
export interface Stop { name: string; snapshot: string; line: string }

const blocked = (why: string): Error => Error(`BLOCKED: ${why}`);

function git(w: World, ...args: string[]): string {
  return execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: w.repo, encoding: 'utf8', env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: w.tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' },
  }).trim();
}

function makeCheckReadTheCart(w: World, check: string, ms: number): void {
  writeFileSync(join(w.repo, check.replace(/\.sh$/, '.test.mjs')), [
    "import assert from 'node:assert/strict';",
    "import { readFileSync } from 'node:fs';",
    "import { test } from 'node:test';",
    `test('${check}', async () => {`,
    `  assert.match(readFileSync('${CART}', 'utf8'), /export function total/);`,
    `  await new Promise((done) => setTimeout(done, ${ms}));`,
    '});',
    '',
  ].join('\n'));
}

function handDefinitionFor(w: World, ask: string): void {
  const handed = JSON.parse(readFileSync(w.drafts, 'utf8')) as { drafts: { ask: string }[] };
  writeFileSync(w.drafts, JSON.stringify({ drafts: handed.drafts.map((draft) => ({ ...draft, ask })) }));
}

function trustTheProject(w: World): void {
  writeFileSync(join(w.home, '.claude.json'), JSON.stringify({ projects: { [w.repo]: { allowedTools: [], hasTrustDialogAccepted: true } } }));
}

async function approveTheRepoChecks(w: World, hub: Hub): Promise<void> {
  const words = `stop checking lint in ${basename(w.repo)}`;
  const said = await control(hub, 'box.say', { words, repo: w.repo }, APPROVAL_MS).catch((error: Error) => { throw blocked(`the box refused "${words}": ${error.message}`); });
  if (typeof said.ask !== 'string') throw blocked(`the box raised no ask for "${words}": ${JSON.stringify(said).slice(0, 600)}`);
  const answered = await run(NODE, [CLI, 'inbox', 'answer', said.ask, 'apply'], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: APPROVAL_MS });
  if (answered.code !== 0) throw blocked(`your approval of the repo's checks was not taken: ${shown(answered)}`);
  const approved = (events: readonly Ev[]): boolean => events.some((e) => e.kind === 'decision.created' && String(e.data.answer).startsWith('approved in '));
  const written = (): boolean => !readFileSync(join(w.repo, SPEC), 'utf8').includes('checks: [lint]');
  const events = await settle(hub, (e) => approved(e) && written(), APPROVAL_MS);
  if (!approved(events) || !written()) throw blocked(`your approval of ${SPEC} was not kept within ${APPROVAL_MS / 1000} s; the file holds ${JSON.stringify(readFileSync(join(w.repo, SPEC), 'utf8'))}`);
  git(w, 'commit', '-qm', 'approve the checks of the repo', '--', SPEC);
}

async function lockedTask(hub: Hub, s: Session, ask: string): Promise<string> {
  const refIn = (events: readonly Ev[]): string | undefined => {
    const asked = events.find((e) => e.kind === 'user.ask' && e.session === s.id && e.data.text === ask);
    const named: unknown = asked?.data.tasks;
    const tasks = Array.isArray(named) ? named.map(String) : [];
    return tasks.find((ref) => events.some((e) => e.kind === 'definition.locked' && e.data.task_ref === ref));
  };
  const ref = refIn(await settle(hub, (e) => refIn(e) !== undefined, LOCKED_MS));
  if (ref === undefined) throw blocked(`the typed ask "${ask}" opened no task with a locked definition within ${LOCKED_MS / 1000} s; the hub's stderr ends ${JSON.stringify(hub.stderr().slice(-1200))}`);
  return ref;
}

async function endTheOpeningTurn(s: Session): Promise<void> {
  const sentOn: string[] = [];
  for (const words of OPENING_WORDS) {
    const { block } = await s.stop(words);
    if (block === undefined) return;
    sentOn.push(block);
  }
  throw blocked(`the turn you opened never ended, its stops were sent on with ${JSON.stringify(sentOn)}`);
}

export async function openLoop(o: { ask?: string; plant?: string } = {}): Promise<Loop> {
  const ask = o.ask ?? TASK;
  const made = await world();
  makeCheckReadTheCart(made, UNIT, 2000);
  makeCheckReadTheCart(made, J, 3_600_000);
  writeFileSync(join(made.repo, SPEC), DRAFTED_SPEC);
  git(made, 'add', '-A');
  git(made, 'commit', '-qm', 'draft the checks of the repo');
  handDefinitionFor(made, ask);
  trustTheProject(made);
  const hub = await startHub(made, o.plant);
  await approveTheRepoChecks(made, hub);
  const w = { ...made, base: git(made, 'rev-parse', 'HEAD') };
  const clock = new Clock(hub);
  const s = new Session(w, clock);
  await s.start();
  await s.typed(ask);
  const ref = await lockedTask(hub, s, ask);
  await endTheOpeningTurn(s);
  return { w, hub, clock, s, ref, stops: [] };
}

async function typeMidTurn({ hub, s }: Loop, n: number): Promise<void> {
  s.queue(MESSAGE);
  await s.editCart(n);
  const heard = (events: readonly Ev[]): boolean => events.some((e) => e.kind === 'user.ask' && e.session === s.id && e.data.text === MESSAGE && e.data.from === 'person');
  if (!heard(await settle(hub, heard, RECORDED_MS))) throw blocked(`the message you typed in turn ${n} was not recorded as yours within ${RECORDED_MS / 1000} s`);
}

async function greenSnapshot({ hub, stops }: Loop, name: string, after: number): Promise<string> {
  const fastRun = (events: readonly Ev[]): Ev | undefined => runsOf(events, UNIT).filter((e) => e.log_pos > after).at(-1);
  const endOf = (events: readonly Ev[]): Ev | undefined => events.find((e) => e.kind === 'run.finished' && e.data.run === fastRun(events)?.data.run);
  const events = await settle(hub, (e) => endOf(e) !== undefined, RECORDED_MS);
  const [ran, ended] = [fastRun(events), endOf(events)];
  if (!ran || ran.data.lane !== 'fast' || ended?.data.outcome !== 'passed') throw blocked(`${name} was not green on its fast-lane check: its run ${JSON.stringify(ran?.data ?? null)}, its end ${JSON.stringify(ended?.data ?? null)}`);
  const snapshot = String(ran.data.commit);
  if (stops.some((stop) => stop.snapshot === snapshot)) throw blocked(`${name} has the snapshot of an earlier stop, ${snapshot}`);
  return snapshot;
}

export async function wakeUpTurn(loop: Loop, o: { claim?: Claim; typed?: true } = {}): Promise<Stop> {
  const { hub, clock, s, ref, stops } = loop;
  const n = stops.length + 1;
  const what = o.claim ? `of the turn that ran ${o.claim}` : o.typed ? 'of the turn you typed a message in' : 'of a turn with no claim and no words of yours';
  const name = `stop ${n}, ${what}`;
  if (n > 1) await clock.pass(MINUTE);
  const after = await lastPos(hub);
  await s.scheduled('/loop keep the cart total right');
  if (o.typed) await typeMidTurn(loop, n);
  else await s.editCart(n);
  if (o.claim === 'deep_claim') await s.deepClaim(ref);
  if (o.claim === 'gh pr create') await s.prCreate();
  await s.wakeup(60);
  const seen = await s.stop();
  if (seen.ran.code !== 0 || seen.block !== undefined) throw blocked(`${name}, got no reply that ends the turn: exit ${seen.ran.code}, ${JSON.stringify(seen.block ?? seen.ran.stderr.slice(0, 600))}`);
  const stop = { name, snapshot: await greenSnapshot(loop, name, after), line: seen.line };
  stops.push(stop);
  return stop;
}

export async function journeysStartedBy({ hub }: Loop, stop: Stop): Promise<string[]> {
  return journeysOn(await runStarted(hub, stop.snapshot, RECORDED_MS), stop.snapshot).map((e) => String(e.data.commit));
}

export function expectStarted(stop: Stop, journeys: readonly string[]): void {
  expect(journeys, `${stop.name}, must start the journey on its snapshot; its line read "${stop.line}"`).toEqual([stop.snapshot]);
}

export async function expectHeld({ hub }: Loop, stop: Stop): Promise<void> {
  expect(stop.line, `${stop.name}, must hold the journey for the loop`).toContain(WAKE_LINE);
  const events = await settle(hub, (e) => heldOf(e, J, stop.snapshot) !== undefined, RECORDED_MS);
  expect(heldOf(events, J, stop.snapshot), `${stop.name}, must leave the journey in a held place nothing has started`).toMatchObject({ started_at: null, replaced_by: null });
  expect(journeysOn(events, stop.snapshot), `${stop.name}, must start no journey on its snapshot`).toEqual([]);
}
