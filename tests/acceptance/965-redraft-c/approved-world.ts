import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { childEnv, control, lastPos, NODE, run } from '../29/h-d.ts';
import {
  allEvents, CART, CLI, Clock, DEEP_HOOK, heldOf, J, journeysOn, judgedStops, opened, runsOf, Session, settle, startHub, stopHub, TASK, UNIT, world,
  type Ev, type Hub, type StopSeen, type World,
} from '../965/helpers.ts';

const SPEC = '.deepbuild/done.yaml';
const DRAFTED_SPEC = 'claims:\n  done:\n    checks: [lint]\nchecks:\n  lint: { type: command, run: "node -e 0" }\n';
const LOADED_MACHINE_MS = 180_000;
const HOUR_MS = 3_600_000;

export interface Play { hub: Hub; clock: Clock; s: Session }
export interface GreenStop { name: string; seen: StopSeen; claim: string; snapshot: string }

const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

function git(repo: string, home: string, ...args: string[]): void {
  execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: repo, encoding: 'utf8', env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' },
  });
}

function makeCheckReadTheCart(repo: string, check: string, realMs: number): void {
  const suite = [
    "import assert from 'node:assert/strict';",
    "import { readFileSync } from 'node:fs';",
    "import { test } from 'node:test';",
    `test('${check}', async () => {`,
    `  assert.match(readFileSync('${CART}', 'utf8'), /export function total/);`,
    `  await new Promise((done) => setTimeout(done, ${realMs}));`,
    '});',
    '',
  ].join('\n');
  writeFileSync(join(repo, check.replace(/\.sh$/, '.test.mjs')), suite);
}

function trustTheProject(w: World): void {
  writeFileSync(join(w.home, '.claude.json'), `${JSON.stringify({ projects: { [w.repo]: { allowedTools: [], hasTrustDialogAccepted: true } } }, null, 2)}\n`);
}

async function approveTheChecks(w: World, hub: Hub): Promise<void> {
  const words = `stop checking lint in ${basename(w.repo)}`;
  const proposed = await control(hub, 'box.say', { words, repo: w.repo }, 120_000).catch((error: Error) => blocked(`the box must take "${words}" as a change you approve: ${error.message}`));
  const answered = await run(NODE, [CLI, 'inbox', 'answer', String(proposed.ask), 'apply'], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: 120_000 });
  if (answered.code !== 0) blocked(`your answer must approve the repo's checks: exit ${answered.code} ${answered.stdout} ${answered.stderr}`);
  const applied = (): boolean => !/checks: \[.*lint/.test(readFileSync(join(w.repo, SPEC), 'utf8'));
  const approved = (events: readonly Ev[]): boolean => applied() && events.some((e) => e.kind === 'decision.created' && String(e.data.answer ?? '').startsWith('approved in'));
  if (!approved(await settle(hub, approved, 120_000))) blocked(`the checks you approved must be in the record and in ${SPEC}`);
  git(w.repo, w.home, 'commit', '-qm', 'the checks as approved', '--', SPEC);
}

async function endTheOpeningTurn(s: Session): Promise<void> {
  for (let stops = 0; stops < 3; stops++) if ((await s.stop('The cart total is next.')).block === undefined) return;
  blocked('the opening turn must end after the one send-back a stop with nothing done gets');
}

export async function playInApprovedRepo(scene: (play: Play) => Promise<void>, o: { plant?: string | undefined; journeyRealMs?: number } = {}): Promise<void> {
  for (const path of [CLI, DEEP_HOOK]) try { readFileSync(path); } catch { blocked(`${basename(path)} is not built`); }
  const w = await world();
  makeCheckReadTheCart(w.repo, UNIT, 2000);
  makeCheckReadTheCart(w.repo, J, o.journeyRealMs ?? HOUR_MS);
  writeFileSync(join(w.repo, SPEC), DRAFTED_SPEC);
  git(w.repo, w.home, 'add', '-A');
  git(w.repo, w.home, 'commit', '-qm', 'the drafted checks');
  trustTheProject(w);
  const hub = await startHub(w, o.plant);
  try {
    await approveTheChecks(w, hub);
    const clock = new Clock(hub);
    const s = new Session(w, clock);
    await s.start();
    await s.typed(TASK);
    await opened(hub, s);
    await endTheOpeningTurn(s);
    const early = runsOf(await allEvents(hub), J);
    if (early.length) blocked('no journey may have run before the turn under test');
    await scene({ hub, clock, s });
  } finally {
    await stopHub(hub);
  }
}

export async function endGreen({ hub, s }: Play, name: string): Promise<GreenStop> {
  const before = await lastPos(hub);
  const seen = await s.stop('The cart rounds each line.');
  if (seen.block !== undefined) blocked(`${name} must end its turn, yet it was sent back: ${seen.block.slice(0, 600)}`);
  const judged = (events: readonly Ev[]) => judgedStops(events.filter((e) => e.log_pos > before), s).at(-1);
  const fastRun = (events: readonly Ev[], claim: string | undefined): Ev | undefined => {
    const started = events.find((e) => e.kind === 'run.started' && e.data.claim === claim && e.data.check === UNIT);
    return started && events.find((e) => e.kind === 'run.finished' && e.data.run === started.data.run);
  };
  const events = await settle(hub, (all) => fastRun(all, judged(all)?.claim) !== undefined, LOADED_MACHINE_MS);
  const stop = judged(events);
  const outcome = fastRun(events, stop?.claim)?.data.outcome;
  if (!stop?.snapshot || outcome !== 'passed') return blocked(`${name} must be judged green on its fast-lane check: ${outcome ?? 'no finished run'}; its hook said ${seen.ran.stdout.slice(0, 400)}`);
  return { name, seen, claim: stop.claim, snapshot: stop.snapshot };
}

export const onceHeldOrStarted = (hub: Hub, stop: GreenStop): Promise<Ev[]> =>
  settle(hub, (events) => heldOf(events, J, stop.snapshot) !== undefined || journeysOn(events, stop.snapshot).length > 0, 60_000);

export const startsOfPlace = (events: readonly Ev[], stop: GreenStop): { by: string; at: number }[] =>
  events.filter((e) => e.kind === 'check.held' && e.data.check === J && e.data.snapshot === stop.snapshot && e.data.started_by !== null)
    .map((e) => ({ by: String(e.data.started_by), at: Number(e.data.started_at) }));

export const moveClockTo = async (clock: Clock, at: number): Promise<void> => clock.pass(Math.ceil(at - clock.now()));

export async function assertionOf(scene: () => Promise<void>): Promise<string> {
  try {
    await scene();
    return 'every expectation held';
  } catch (error) {
    if (error instanceof Error && error.name === 'AssertionError') return error.message;
    throw error;
  }
}
