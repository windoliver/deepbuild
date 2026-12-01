import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CLI, COMMIT_MESSAGE, COVERED, Claude, NODE, PROMPT, REPO, afterStopProblems, allCommits, allEvents, answers, callId, checkout, childEnv, cleanup, commitsBetween, deep, handCommit,
  jsonLines, makeHome, newSession, own, parseObject, payload, recordedCommits, shared, socketOf, typedPrompt, waitFor,
  type Call, type Ev, type Home, type Line, type Ran, type Repo, type Session,
} from '../668/helpers.ts';

export { afterStopProblems, cleanup, shared };

export const ID = '#1726.5059d3ef';
export const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
export const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');

const HOOKS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'Stop', 'SessionEnd'];
const TOOL_HOOKS = new Set(['PreToolUse', 'PostToolUse', 'PostToolUseFailure']);

export function ourSettings(): string {
  const groups = Object.fromEntries(HOOKS.map((event) => {
    const entry = { type: 'command', command: `exec '${DEEP_HOOK}' claude-code ${event}`, timeout: 60 };
    return [event, [TOOL_HOOKS.has(event) ? { matcher: '*', hooks: [entry] } : { hooks: [entry] }]];
  }));
  return `${JSON.stringify({ hooks: groups }, null, 2)}\n`;
}

export interface Hub { pid: number; stderr(): string }

export async function startHub(h: Home): Promise<Hub> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: h.tmp, env: childEnv(h), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  let exited = false;
  child.stdout!.setEncoding('utf8').on('data', (d: string) => (out += d));
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  child.on('exit', () => (exited = true));
  const ready = await waitFor(() => (exited ? { gone: true } as Line : out.includes('\n') ? parseObject(out.split('\n')[0]!) ?? { unparsed: out } : undefined), 120_000);
  if (!ready || ready.ready !== true) throw Error(`${ID} BLOCKED: deep hub run did not start: ready line ${JSON.stringify(ready ?? null)}, stderr ${JSON.stringify(err.slice(-2000))}`);
  const pid = Number(ready.pid ?? child.pid);
  own(pid);
  if (!(await waitFor(() => answers(socketOf(h)), 60_000))) throw Error(`${ID} BLOCKED: no hub answers at ${socketOf(h)}: stderr ${JSON.stringify(err.slice(-2000))}`);
  return { pid, stderr: () => err };
}

const signal = (pid: number, sig: NodeJS.Signals) => {
  try { process.kill(pid, sig); } catch (error) { void error; }
};
export const freeze = (hub: Hub) => signal(hub.pid, 'SIGSTOP');
export const thaw = (hub: Hub) => signal(hub.pid, 'SIGCONT');

export function spooled(h: Home): Line[] {
  const dir = join(h.root, 'spool');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => n.endsWith('.jsonl')).sort().flatMap((n) => jsonLines(readFileSync(join(dir, n), 'utf8')));
}

function appendTranscript(s: Session, entry: Line): void {
  const line = { parentUuid: null, isSidechain: false, uuid: randomUUID(), timestamp: new Date().toISOString(), sessionId: s.id, cwd: s.cwd, version: COVERED, userType: 'external', entrypoint: 'cli', ...entry };
  writeFileSync(s.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
}

export interface LateWorld {
  h: Home; repo: Repo; hub: Hub; session: string; calls: Call[];
  made: { sha: string; subject: string }[]; hand: { sha: string; subject: string }; others: { sha: string; subject: string }[];
  spool: Line[];
  atStop: { events: Ev[]; status: Ran; sessions: string[] } | undefined;
  settled: { events: Ev[]; status: Ran; sessions: string[] };
}

const sessionsOf = (events: readonly Ev[]) => [...new Set(events.map((e) => e.session).filter((s): s is string => typeof s === 'string'))];
const stopOf = (events: readonly Ev[], session: string) => events.some((e) => e.session === session && e.kind === 'agent.stop');

export async function lateWorld(): Promise<LateWorld> {
  if (!existsSync(DEEP_HOOK)) throw Error(`${ID} BLOCKED: ${DEEP_HOOK} is missing; build it first with cargo build --locked -q -p deep-hook`);
  if (!existsSync(CLI)) throw Error(`${ID} BLOCKED: ${CLI} is missing; build the workspaces first with npm run build --workspaces`);
  const h = makeHome({ fast: true });
  mkdirSync(h.root, { recursive: true, mode: 0o700 });
  writeFileSync(join(h.root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(h.settings, ourSettings());
  const repo = checkout(h);
  const hub = await startHub(h);
  const claude = Claude.start(h);
  let frozen = false;
  try {
    const s = newSession(h, repo.dir);
    const fire = async (event: string, extra: Line = {}) => {
      const fired = await claude.hook(event, payload(s, event, extra));
      if (fired.settingsError) throw Error(`${ID} BLOCKED: the Claude Code stand-in couldn't read ${h.settings}: ${fired.settingsError}`);
      if (!fired.ran.length) throw Error(`${ID} BLOCKED: no hook entry ran for ${event} from ${h.settings}`);
      return fired;
    };
    await fire('SessionStart');
    typedPrompt(s, PROMPT);
    await fire('UserPromptSubmit', { prompt: PROMPT });
    const calls: Call[] = [];
    const before = async (name: string, input: Line): Promise<string> => {
      const id = callId();
      appendTranscript(s, { type: 'assistant', message: { role: 'assistant', model: 'claude-haiku-5-5', content: [{ type: 'tool_use', id, name, input }] } });
      await fire('PreToolUse', { tool_name: name, tool_input: input, tool_use_id: id });
      return id;
    };
    const after = async (id: string, name: string, input: Line, done: { failed: boolean; response: Line; error: string }) => {
      appendTranscript(s, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: done.failed ? done.error : JSON.stringify(done.response), ...(done.failed ? { is_error: true } : {}) }] } });
      if (done.failed) await fire('PostToolUseFailure', { tool_name: name, tool_input: input, tool_use_id: id, error: done.error, is_interrupt: false, duration_ms: 80 });
      else await fire('PostToolUse', { tool_name: name, tool_input: input, tool_response: done.response, tool_use_id: id, duration_ms: 40 });
      calls.push({ id, name, input, failed: done.failed });
    };
    const ran = async (command: string) => {
      const r = await claude.exec(command, repo.dir);
      return { failed: r.code !== 0, response: { stdout: r.stdout, stderr: r.stderr, interrupted: false, isImage: false, noOutputExpected: false }, error: `Exit code ${r.code}\n${`${r.stdout}${r.stderr}`.trim()}`.slice(0, 4000) };
    };
    const bash = async (command: string, description: string) => {
      const input = { command, description };
      const id = await before('Bash', input);
      const done = await ran(command);
      await after(id, 'Bash', input, done);
      return done;
    };
    const cart = join(repo.dir, 'src', 'cart.js');
    if (!(await bash('node --test', 'Run the checkout tests')).failed) throw Error(`${ID} BLOCKED: the fixture's checkout test passed before the fix`);
    const read = { file_path: cart };
    await after(await before('Read', read), 'Read', read, { failed: false, response: { type: 'text', file: { filePath: cart, content: readFileSync(cart, 'utf8'), numLines: 4, startLine: 1, totalLines: 4 } }, error: '' });
    const edit = { file_path: cart, old_string: 'sum + line.priceCents,', new_string: 'sum + line.priceCents * line.quantity,', replace_all: false };
    const editId = await before('Edit', edit);
    writeFileSync(cart, readFileSync(cart, 'utf8').replace(edit.old_string, edit.new_string));
    await after(editId, 'Edit', edit, { failed: false, response: { filePath: cart, oldString: edit.old_string, newString: edit.new_string, replaceAll: false }, error: '' });
    if ((await bash('node --test', 'Run the checkout tests again')).failed) throw Error(`${ID} BLOCKED: the fixture's checkout test still fails after the fix`);
    const commitInput = { command: `git commit -am "${COMMIT_MESSAGE}"`, description: 'Commit the fix' };
    const commitId = await before('Bash', commitInput);
    const committed = await ran(commitInput.command);
    if (committed.failed) throw Error(`${ID} BLOCKED: the session's commit failed: ${committed.error}`);
    const heard = await waitFor(async () => (await allEvents(h)).some((e) => e.session === s.id && e.kind === 'tool.before' && e.data?.call === commitId), 60_000);
    if (!heard) throw Error(`${ID} INCONCLUSIVE: the hub never recorded the commit call's PreToolUse (${commitId}) while it answered, so the late part can't start from a hub that heard the session up to its commit`);
    freeze(hub);
    frozen = true;
    await after(commitId, 'Bash', commitInput, committed);
    const words = 'The cart total now counts quantities; the test passes and the fix is committed.';
    appendTranscript(s, { type: 'assistant', message: { role: 'assistant', model: 'claude-haiku-5-5', content: [{ type: 'text', text: words }] } });
    await fire('Stop', { stop_hook_active: false, last_assistant_message: words });
    await fire('SessionEnd', { reason: 'prompt_input_exit' });
    const spool = spooled(h);
    const late = (event: string, call?: string) => spool.some((l) => l.event === event && l.late === true && l.payload?.session_id === s.id && (call === undefined || l.payload?.tool_use_id === call));
    const missing = [['PostToolUse', commitId], ['Stop'], ['SessionEnd']].filter(([event, call]) => !late(event!, call));
    if (missing.length) throw Error(`${ID} INCONCLUSIVE: with the hub stopped, deep-hook must have spooled these hooks marked late: ${missing.map((m) => m.join(' ')).join(', ')}; the spool holds ${JSON.stringify(spool.map((l) => [l.event, l.late, l.payload?.session_id]))}`);
    const made = commitsBetween(h, repo, repo.base);
    const hand = handCommit(h, repo);
    const others = allCommits(h, repo).filter((c) => !made.some((m) => m.sha === c.sha));
    thaw(hub);
    frozen = false;
    const firstStop = await waitFor(async () => { const events = await allEvents(h); return stopOf(events, s.id) ? events : undefined; }, 60_000);
    const atStop = firstStop ? { events: firstStop, status: await deep(h, ['status'], { cwd: repo.dir, timeoutMs: 120_000 }), sessions: sessionsOf(firstStop) } : undefined;
    await waitFor(async () => {
      const events = await allEvents(h);
      return stopOf(events, s.id) && events.some((e) => e.session === s.id && e.kind === 'session.end') && made.every((c) => recordedCommits(events, s.id).includes(c.sha));
    }, 60_000);
    const events = await allEvents(h);
    const status = await deep(h, ['status'], { cwd: repo.dir, timeoutMs: 120_000 });
    return { h, repo, hub, session: s.id, calls, made, hand, others, spool, atStop, settled: { events, status, sessions: sessionsOf(events) } };
  } finally {
    if (frozen) thaw(hub);
    claude.exit();
  }
}
