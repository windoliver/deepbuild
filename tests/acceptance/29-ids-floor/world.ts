import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  allEvents, BEHAVIOR, childEnv, CLI, decision, draftFor, lastPos, makeWorld, NODE, own, parseObject, REPO, req, said, Session, settle, shown, sleep,
  type Ev, type Hub, type Line, type Ran, type World,
} from '../29/h-d.ts';

export { allEvents, BEHAVIOR, decision, said, shown, sleep };
export type { Ev, Hub, Ran };

export const OK_CHECK = '.deepbuild/checks/ok.sh';
export const OK_BYTES = "#!/bin/sh\n# R1: the change works. Passes on the base and on the change, and fails once checkToken is gone.\ngrep -q 'export function checkToken' src/auth.ts\n";
export const OK_CHANGED = "#!/bin/sh\n# R1: the change works. Loosened after the lock.\ngrep -q 'checkToken' src/auth.ts\n";
export const TEST_FILE = 'test/auth.test.ts';
export const TEST_NAME = 'rejects expired tokens';
const TEST_BYTES = `import { it } from 'node:test';\nimport { checkToken } from '../src/auth.ts';\nit('${TEST_NAME}', () => { if (checkToken({ exp: 0 })) throw Error('accepted'); });\n`;
export const QUESTION = 'explain how the auth middleware checks expiry';

export interface Scene { w: World; hub: Hub; s: Session; task: string; lockedHash: string }

function git(cwd: string, args: string[]): void {
  execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: dirname(cwd), GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
}

export const SORTER = JSON.stringify({ rule: 'answers-nothing', proceed: [] });
async function startHubFor(w: World, safe: boolean): Promise<Hub> {
  const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DRAFTS: w.drafts, DEEP_HUB_TEST_WORK: w.work, DEEP_HUB_TEST_SORTER: SORTER });
  const child = spawn(NODE, [CLI, 'hub', 'run', ...(safe ? ['--safe'] : [])], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  const ready = await Promise.race([
    new Promise<Line | undefined>((resolve) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) resolve(parseObject(out.split('\n')[0]!));
      });
    }),
    exit.then(() => undefined),
    // deadline: a hub that never says it is ready is BLOCKED rather than a hang
    new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 120_000).unref()),
  ]);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub${safe ? ' in safe mode' : ''} did not start: ${err.slice(-1500)}`);
  if (safe && ready.safe !== true) throw Error(`BLOCKED: deep hub run --safe did not report safe mode in its ready line: ${JSON.stringify(ready)}`);
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), home: w.home, root: w.root, child, exit, readyAt: Date.now(), clock: undefined, plant: undefined, stderr: () => err };
}

export async function scene(o: { deliverables?: string[]; safe?: boolean } = {}): Promise<Scene> {
  const draft = draftFor(BEHAVIOR, {
    requirements: [req('R1', 'expired tokens are rejected', { check: OK_CHECK, on_base: 'passes' })],
    deliverables: o.deliverables ?? ['src/auth.ts'],
  });
  const w = makeWorld({ drafts: [draft] });
  mkdirSync(join(w.repo, 'test'), { recursive: true });
  writeFileSync(join(w.repo, OK_CHECK), OK_BYTES);
  chmodSync(join(w.repo, OK_CHECK), 0o755);
  writeFileSync(join(w.repo, TEST_FILE), TEST_BYTES);
  git(w.repo, ['add', '-A']);
  git(w.repo, ['commit', '-q', '-m', 'the check and the test']);
  const hub = await startHubFor(w, o.safe === true);
  const s = new Session(w);
  await s.start();
  await s.typed(BEHAVIOR);
  const events = await settle(hub, (es) => {
    const ask = es.find((e) => e.kind === 'user.ask' && e.session === s.id && e.data.text === BEHAVIOR);
    const task = Array.isArray(ask?.data.tasks) ? ask!.data.tasks[0] : undefined;
    return typeof task === 'string' && es.some((e) => e.kind === 'definition.locked' && e.data.task_ref === task);
  }, 60_000);
  const ask = events.find((e) => e.kind === 'user.ask' && e.session === s.id && e.data.text === BEHAVIOR);
  const task = Array.isArray(ask?.data.tasks) && ask!.data.tasks.length === 1 ? String(ask!.data.tasks[0]) : undefined;
  if (!task) throw Error(`BLOCKED: the prompt "${BEHAVIOR}" opened no task: ${said(ask)}`);
  const lock = events.find((e) => e.kind === 'definition.locked' && e.data.task_ref === task);
  if (!lock || typeof lock.data.hash !== 'string') throw Error(`BLOCKED: ${task}'s definition did not lock: ${events.filter((e) => e.kind.startsWith('definition.')).map(said).join('; ') || 'no definition event'}; hub stderr ${hub.stderr().slice(-800)}`);
  return { w, hub, s, task, lockedHash: lock.data.hash };
}

let edits = 0;
export async function work(sc: Scene): Promise<void> {
  edits++;
  await sc.s.edit('src/auth.ts', 'export function checkToken', `export const step${edits} = ${edits};\nexport function checkToken`);
}
export const read = (sc: Scene, file: string): Promise<void> => sc.s.read(file);
export async function bash(sc: Scene, command: string, stdout: string): Promise<void> {
  const r = await sc.s.call('Bash', { command, description: 'Run the tests' }, { response: { stdout, stderr: '', interrupted: false, isImage: false } });
  if (!r.allowed) throw Error(`BLOCKED: the Bash call \`${command}\` must be allowed: ${shown(r.before)}`);
}
export async function create(sc: Scene, file: string, content: string): Promise<void> {
  const path = join(sc.s.cwd, file);
  const r = await sc.s.call('Write', { file_path: path, content }, {
    response: { type: 'create', filePath: path, content, structuredPatch: [] },
    effect: () => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, content); },
  });
  if (!r.allowed) throw Error(`BLOCKED: the Write of ${file} must be allowed: ${shown(r.before)}`);
}
export const change = (sc: Scene, file: string, bytes: string): void => writeFileSync(join(sc.w.repo, file), bytes);
export const bytesOf = (sc: Scene, file: string): string => readFileSync(join(sc.w.repo, file), 'utf8');

export interface Claimed { ran: Ran; claim: string | undefined; made: Ev | undefined; reply: string }
export function replyOf(r: Ran): string {
  const o = parseObject(r.stdout.trim());
  const parts = [o?.reason, o?.systemMessage, o?.stopReason, o?.hookSpecificOutput?.additionalContext].filter((p): p is string => typeof p === 'string');
  return parts.length ? parts.join('\n') : r.stdout;
}
export async function stopWith(sc: Scene, words: string): Promise<Claimed> {
  const after = await lastPos(sc.hub);
  const ran = await sc.s.stop(words);
  const events = await allEvents(sc.hub);
  const made = events.find((e) => e.log_pos > after && e.kind === 'claim.made' && e.data.task_ref === sc.task);
  return { ran, claim: made ? `claim:${made.id}` : undefined, made, reply: replyOf(ran) };
}

export const runsFor = (events: readonly Ev[], claim: string | undefined): Ev[] => events.filter((e) => e.kind === 'run.started' && claim !== undefined && e.data.claim === claim);
export const verdictsFor = (events: readonly Ev[], claim: string | undefined): Ev[] => events.filter((e) => e.kind === 'verdict.made' && claim !== undefined && (e.subject === claim || e.data.claim === claim));
export async function quiet(hub: Hub, claim: string | undefined): Promise<Ev[]> {
  const deadline = Date.now() + 90_000;
  let seen = -1;
  while (Date.now() < deadline) {
    const events = await allEvents(hub);
    const runs = runsFor(events, claim);
    const finished = new Set(events.filter((e) => e.kind === 'run.finished').map((e) => String(e.data.run)));
    const mine = runs.length + verdictsFor(events, claim).length;
    const done = verdictsFor(events, claim).length > 0 && runs.every((r) => finished.has(String(r.data.run)));
    if (done && mine === seen) return events;
    seen = done ? mine : -1;
    // deadline: paces the poll for the claim's runs and verdicts, bounded by the loop's clock
    await sleep(2000);
  }
  return allEvents(hub);
}
