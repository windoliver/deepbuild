import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { answer, control } from '../29/h-d.ts';
import {
  Clock, J, MINUTE, Session, TASK, UNIT, allEvents, judgedAt, judgedStops, opened, runsOf, settle, startHub, world,
  type Ev, type HeldRecord, type Hub, type StopSeen, type World, type WorldOptions,
} from '../965/helpers.ts';

export const TEST_MS = 15 * MINUTE;
export const STARTS_WITHIN = MINUTE;
const SETUP_MS = 120_000;
const SPEC_FILE = '.deepbuild/done.yaml';
const DROPPED = 'lint';
const DRAFTED_SPEC = `claims:\n  done:\n    checks: [${DROPPED}]\nchecks:\n  ${DROPPED}: { type: command, run: "node --check .deepbuild/checks/unit.test.mjs" }\n`;

const blocked = (why: string): Error => Error(`BLOCKED: ${why}`);

function commitAll(w: World, message: string): void {
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: w.repo, encoding: 'utf8', env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: w.tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' },
  });
  git('add', '-A');
  git('commit', '-q', '-m', message);
}

function makeCheckReadTheCart(w: World, check: string): void {
  const file = join(w.repo, check.replace(/\.sh$/, '.test.mjs'));
  const text = readFileSync(file, 'utf8');
  const reading = text.replace('async () => {', "async () => { readFileSync('src/cart.ts');");
  if (reading === text) throw blocked(`${check}'s suite has no test body to read src/cart.ts in`);
  writeFileSync(file, `import { readFileSync } from 'node:fs';\n${reading}`);
}

async function approveTheReposChecks(w: World, hub: Hub): Promise<void> {
  const words = `stop checking ${DROPPED} in ${basename(w.repo)}`;
  const said = await control(hub, 'box.say', { words, repo: w.repo }, SETUP_MS).catch((error: unknown) => { throw blocked(`the box did not take "${words}": ${String(error)}`); });
  const isCard = (e: Ev): boolean => e.kind === 'ask.created' && `ask:${e.id}` === said.ask;
  const card = (await settle(hub, (events) => events.some(isCard))).find(isCard);
  if (!card) throw blocked(`"${words}" came back as no proposed change: ${JSON.stringify(said).slice(0, 600)}`);
  const answered = await answer(w, card, 'apply');
  if (answered.code !== 0) throw blocked(`the approval of "${words}" was not taken: ${answered.stderr.slice(0, 600)}`);
  const approved = (events: readonly Ev[]): boolean => /checks: \[\s*\]/.test(readFileSync(join(w.repo, SPEC_FILE), 'utf8'))
    && events.some((e) => e.kind === 'decision.created' && String(e.data.answer ?? '').startsWith('approved in'));
  if (!approved(await settle(hub, approved, SETUP_MS))) throw blocked(`${SPEC_FILE} was not approved within ${SETUP_MS / 1000} s`);
}

export interface Opened { hub: Hub; clock: Clock; s: Session }

export async function openAskInApprovedRepo(o: WorldOptions = {}): Promise<Opened> {
  const w = await world(o);
  makeCheckReadTheCart(w, UNIT);
  makeCheckReadTheCart(w, J);
  writeFileSync(join(w.repo, SPEC_FILE), DRAFTED_SPEC);
  commitAll(w, 'Draft the checks');
  const hub = await startHub(w);
  await approveTheReposChecks(w, hub);
  commitAll(w, 'Keep the approved checks');
  const clock = new Clock(hub);
  const s = new Session(w, clock);
  await s.start();
  await s.typed(TASK);
  await opened(hub, s);
  return { hub, clock, s };
}

export async function goIdleWithTheAskOpen({ s }: Opened): Promise<void> {
  const words = 'Nothing is changed yet: the pricing session decides how a line is rounded and sends it here.';
  const first = await s.stop(words);
  if (first.block === undefined) return;
  const second = await s.stop(words);
  if (second.block !== undefined) throw blocked(`the session could not go idle with its ask open: ${second.block.slice(0, 600)}`);
}

export async function messageFromAnotherSession({ hub, s }: Opened, text: string): Promise<void> {
  await s.peer(text);
  const arrived = (e: Ev): boolean => e.kind === 'user.ask' && e.session === s.id && e.data.text === text;
  const prompt = (await settle(hub, (events) => events.some(arrived))).find(arrived);
  if (prompt?.data.from !== 'session') throw blocked(`the message "${text}" must be recorded with the origin session: ${JSON.stringify(prompt?.data ?? null).slice(0, 600)}`);
}

export interface GreenStop { seen: StopSeen; claim: string; snapshot: string }

export async function greenStop({ hub, s }: Opened): Promise<GreenStop> {
  const before = judgedStops(await allEvents(hub), s).length;
  const seen = await s.stop();
  if (seen.block !== undefined) throw blocked(`the stop was sent back, so its turn did not end green: ${seen.block.slice(0, 600)}`);
  const { events, stop } = await judgedAt(hub, s, before + 1, seen);
  if (!stop.held) throw blocked('the stop was not held for its fast-lane check, as in a repo with no approved checks');
  const quick = runsOf(events, UNIT).find((e) => e.data.claim === stop.claim);
  const ended = events.find((e) => e.kind === 'run.finished' && e.data.run === quick?.data.run);
  if (quick?.data.lane !== 'fast' || ended?.data.outcome !== 'passed') throw blocked(`the stop's 2 s check must pass in the fast lane: lane ${String(quick?.data.lane)}, outcome ${String(ended?.data.outcome)}`);
  return { seen, claim: stop.claim, snapshot: stop.snapshot! };
}

export const passUntil = (clock: Clock, at: number): Promise<void> => clock.pass(Math.ceil(at - clock.now()));

export function loopHoldOf(events: readonly Ev[], snapshot: string): HeldRecord | undefined {
  const places = events.filter((e) => e.kind === 'check.held' && e.data.check === J && e.data.snapshot === snapshot).map((e) => e.data as unknown as HeldRecord);
  return places.filter((place) => place.reason === places[0]?.reason).at(-1);
}
