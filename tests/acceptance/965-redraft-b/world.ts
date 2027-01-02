import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { openRecord, openTrust } from '../../../packages/record/src/index.ts';
import { childEnv, control, NODE, REPO, run, shown } from '../29/h-d.ts';
import { Clock, CLI, opened, parseLine, Session, settle, startHub, stopHub, TASK, UNIT, world, type Ev, type Hub, type World, type WorldOptions } from '../965/helpers.ts';

export const TEST_MS = 900_000;
export const RECORDED_MS = 60_000;
export const STARTS_WITHIN_MS = 45_000;
const APPROVAL_MS = 120_000;

const SPEC_FILE = '.deepbuild/done.yaml';
const TAKEN_OUT = 'lint';
const DRAFTED_LIST = `checks: [${TAKEN_OUT}]`;
const DRAFTED_SPEC = ['claims:', '  done:', `    ${DRAFTED_LIST}`, 'checks:', `  ${TAKEN_OUT}: { type: command, run: "node -e 0" }`, ''].join('\n');
const OPENING_WORDS = 'I will keep the cart total right in a loop.';

export interface LoopSession { hub: Hub; clock: Clock; session: Session }

export async function inLoopSession(options: { plant?: string | undefined; world?: WorldOptions }, scenario: (opened: LoopSession) => Promise<void>): Promise<void> {
  programsBuilt();
  const w = await world(options.world);
  commitSpec(w, DRAFTED_SPEC, 'Draft the checks');
  await trustProject(w);
  const hub = await startHub(w, options.plant);
  try {
    await approveChecks(w, hub);
    const clock = new Clock(hub);
    const session = new Session(w, clock);
    await session.start();
    await session.typed(TASK);
    await opened(hub, session);
    await endOpeningTurn(session);
    await scenario({ hub, clock, session });
  } finally {
    await stopHub(hub);
  }
}

function runFinished(events: readonly Ev[], check: string, claim: string): Ev | undefined {
  const started = events.find((e) => e.kind === 'run.started' && e.data.check === check && e.data.claim === claim);
  return started && events.find((e) => e.kind === 'run.finished' && e.data.run === started.data.run);
}

export async function fastLaneEnded(hub: Hub, claim: string): Promise<Ev> {
  const ended = runFinished(await settle(hub, (events) => runFinished(events, UNIT, claim) !== undefined, RECORDED_MS), UNIT, claim);
  if (ended?.data.outcome !== 'passed') throw Error(`BLOCKED: the stop must be green, its fast-lane check passed: it reads ${JSON.stringify(ended?.data ?? 'no end')}`);
  return ended;
}

function programsBuilt(): void {
  const needed = [CLI, ...['deep-hook', 'deep-show', 'deep-evidence', 'deep-js-list'].map((name) => join(REPO, 'target/debug', name))];
  const missing = needed.filter((path) => !existsSync(path)).map((path) => path.slice(REPO.length));
  if (missing.length) throw Error(`BLOCKED: the hub needs ${missing.join(', ')}, not built in this checkout`);
}

function commitSpec(w: World, text: string, message: string): void {
  writeFileSync(join(w.repo, SPEC_FILE), text);
  const git = (...args: string[]): string => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: w.repo, env: childEnv(w.home, { GIT_CONFIG_NOSYSTEM: '1' }), encoding: 'utf8' });
  git('add', '--', SPEC_FILE);
  git('commit', '-q', '-m', message);
}

async function trustProject(w: World): Promise<void> {
  const record = await openRecord({ path: join(w.root, 'ledger.db'), now: Date.now });
  try {
    const trust = await openTrust({ record, now: Date.now });
    await trust.answer({ writer: 'app', actor: 'you', scope: 'you' }, w.repo, true);
  } finally {
    await record.close();
  }
}

async function approveChecks(w: World, hub: Hub): Promise<void> {
  const words = `stop checking ${TAKEN_OUT} in ${basename(w.repo)}`;
  const said = await control(hub, 'box.say', { words, repo: w.repo }, APPROVAL_MS).catch((error: unknown) => {
    throw Error(`BLOCKED: the box must take "${words}": ${error instanceof Error ? error.message : String(error)}`);
  });
  if (typeof said.ask !== 'string') throw Error(`BLOCKED: the box must answer "${words}" with a proposed change's ask: ${JSON.stringify(said).slice(0, 600)}`);
  const answered = await run(NODE, [CLI, 'inbox', 'answer', said.ask, 'apply'], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: APPROVAL_MS });
  if (answered.code !== 0) throw Error(`BLOCKED: your approval of the repo's checks must be taken: ${shown(answered)}`);
  const spec = (): string => readFileSync(join(w.repo, SPEC_FILE), 'utf8');
  await settle(hub, () => !spec().includes(DRAFTED_LIST), APPROVAL_MS);
  if (spec().includes(DRAFTED_LIST)) throw Error(`BLOCKED: the approved ${SPEC_FILE} must be written without ${TAKEN_OUT}: it holds ${JSON.stringify(spec())}`);
  commitSpec(w, spec(), 'Commit the approved checks');
}

async function endOpeningTurn(session: Session): Promise<void> {
  const first = await session.stop(OPENING_WORDS);
  if (first.block === undefined) return;
  const again = await session.hook('Stop', { stop_hook_active: true, last_assistant_message: OPENING_WORDS });
  if (parseLine(again.stdout)?.decision === 'block') throw Error(`BLOCKED: a turn that did nothing gets one send-back, then ends: ${shown(again)}`);
}
