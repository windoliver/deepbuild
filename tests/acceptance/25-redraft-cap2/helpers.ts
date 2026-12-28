import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const AC10 = 'AC10 #25.3d50cff2';
export const CAP = 8;
export const STOP_HOLD_MS = 60_000;

const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const WIRE = join(CHECKOUT, 'packages/hub/dist/wire.js');
const STAND_IN = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));
const DROPPED = /^(?:DEEP_|NODE_TEST|CLAUDE|XDG_|GIT_|ANTHROPIC_|OPENAI_|CODEX_|MCP_)/;
const ASK_SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};

type Obj = Record<string, any>;
export interface Hub { home: string; root: string; work: string; socket: string; env: NodeJS.ProcessEnv; ulid: (t: number) => string }
export interface Fired { ack: unknown; reply: Obj | null; timedOut?: boolean }
export interface Ask { id: string; question: string; option: { id: string; label: string } }
export interface Turn { hub: Hub; session: string; transcript: string; ppid: number; prompt: string; asks: Ask[]; agent: StandIn }
export type Kind = 'answer' | 'send-back';
export interface Continuation { k: number; kind: Kind; carries: string[]; stop: Fired; endedBeforeAnswer: boolean; answerExitedAfterMs?: number; ask?: string }
export interface Run { turn: Turn; continuations: Continuation[]; logBeforeNinth: number; next: Fired }

const children: { child: ChildProcess; exited: Promise<unknown> }[] = [];
const homes: string[] = [];

const parsed = (raw: string): any => { try { return JSON.parse(raw); } catch { return undefined; } };
const timeUp = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms)); // deadline: only raced against the promise it bounds, so a wait that never ends turns into a finding
export const shown = (hub: Hub, value: unknown): string => JSON.stringify(value ?? null).replaceAll(hub.home, '~').replaceAll(CHECKOUT, '<checkout>/').slice(0, 2500);

function tracked(child: ChildProcess): Promise<unknown> {
  const exited = new Promise((done) => child.once('exit', done));
  children.push({ child, exited });
  return exited;
}

export async function stopEverything(): Promise<void> {
  for (const { child, exited } of children.splice(0).reverse()) {
    if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) continue;
    process.kill(child.pid, 'SIGTERM');
    const timer = setTimeout(() => { if (child.exitCode === null && child.signalCode === null && child.pid !== undefined) process.kill(child.pid, 'SIGKILL'); }, 20_000); // deadline: a child that ignores SIGTERM is killed, so teardown ends
    await exited;
    clearTimeout(timer);
  }
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

function gitRepo(dir: string, home: string): void {
  mkdirSync(dir, { recursive: true });
  const git = (args: string[]) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd: dir, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
  git(['init', '-q', '-b', 'main']);
  writeFileSync(join(dir, 'header.css'), '.header { color: black; }\n');
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
}

export async function startHub(): Promise<Hub> {
  if (!existsSync(CLI) || !existsSync(WIRE)) throw Error('BLOCKED: <checkout>/packages/cli/dist/main.js or packages/hub/dist/wire.js is not built; run npm run build --workspaces');
  const home = realpathSync(mkdtempSync('/tmp/dc25c2-'));
  homes.push(home);
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: ASK_SETTINGS }, null, 2)}\n`);
  const confirm = join(home, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const work = join(home, 'work');
  gitRepo(work, home);
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  Object.assign(env, { HOME: home, DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_SEND_BACK: '1' });
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const exited = tracked(child);
  let stderr = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
  const ready = await Promise.race([
    new Promise((done) => child.stdout!.once('data', () => done(true))),
    exited.then(() => false),
    timeUp(60_000).then(() => false),
  ]);
  if (!ready) throw Error(`BLOCKED: the hub did not start: ${stderr.replaceAll(CHECKOUT, '<checkout>/').replaceAll(home, '~').slice(-1500)}`);
  child.stdout!.resume();
  const { ulid } = (await import(pathToFileURL(WIRE).href)) as { ulid: (t: number) => string };
  return { home, root, work, env, ulid, socket: join(root, 'hub.sock') };
}

let lastSeq = 0n;
function hook(hub: Hub, ppid: number, event: string, payload: Obj): Promise<Fired> {
  const now = BigInt(Date.now()) * 1_000_000n;
  lastSeq = now > lastSeq ? now : lastSeq + 1n;
  const line = `${JSON.stringify({ v: 1, agent: 'claude-code', event, seq: String(lastSeq), id: hub.ulid(Date.now()), pid: ppid, ppid, matched: [], payload })}\n`;
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let got = '';
    let sent = false;
    const timer = setTimeout(() => { sock.destroy(); resolve({ ack: null, reply: null, timedOut: true }); }, STOP_HOLD_MS + 90_000); // deadline: a hook the hub never answers ends as timed out, past any stop hold
    sock.setEncoding('utf8');
    sock.on('data', (d: string) => {
      got += d;
      if (!sent && got.includes('\n')) { sent = true; sock.write(line); }
    });
    sock.on('close', () => {
      clearTimeout(timer);
      const lines = got.split('\n').filter(Boolean);
      resolve({ ack: lines[1] === undefined ? null : parsed(lines[1]) ?? lines[1], reply: lines[2] === undefined ? null : parsed(lines[2]) ?? { raw: lines[2] } });
    });
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
  });
}

function cliSocket(hub: Hub, method: string, params: Obj, onLine: (line: Obj | undefined) => void): net.Socket {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  const sock = net.connect(hub.socket);
  let buffer = '';
  let step = 0;
  sock.setEncoding('utf8');
  sock.on('error', () => onLine(undefined));
  sock.on('close', () => onLine(undefined));
  sock.on('data', (chunk: string) => {
    buffer += chunk;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const line = parsed(buffer.slice(0, i)) ?? {};
      buffer = buffer.slice(i + 1);
      if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`); }
      else if (step === 1 && typeof line.role === 'string') { step = 2; sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`); }
      else onLine(line);
    }
  });
  return sock;
}

function control(hub: Hub, method: string, params: Obj): Promise<Obj> {
  return new Promise((resolve) => {
    let finished = false;
    const finish = (value: Obj) => { if (finished) return; finished = true; clearTimeout(timer); sock.destroy(); resolve(value); };
    const sock = cliSocket(hub, method, params, (line) => {
      if (line === undefined) finish({ error: `the hub closed the connection before it answered ${method}` });
      else if (line.id === 1 || 'error' in line) finish(line);
    });
    const timer = setTimeout(() => finish({ error: `no reply to ${method} within 30 s` }), 30_000); // deadline: a control call the hub never answers ends the wait for it
  });
}

export async function eventsOf(hub: Hub): Promise<Obj[]> {
  const out: Obj[] = [];
  let after = 0;
  for (;;) {
    const read = await control(hub, 'events.read', { after, limit: 1000 });
    if (read.error !== undefined) throw Error(`BLOCKED: events.read was refused: ${shown(hub, read)}`);
    const events: Obj[] = read.result?.events ?? [];
    if (!events.length) return out;
    out.push(...events);
    after = Number(events.at(-1)!.log_pos);
  }
}

export const sessionOf = (e: Obj): unknown => e.session ?? e.session_id;
export const readingText = (e: Obj): string => String(e.data?.reading ?? '');

interface StandIn { pid: number; open: () => Promise<Obj>; call: (conn: number, method: string, params: Obj, ms: number) => Promise<Obj> }

function standIn(hub: Hub): StandIn {
  const child = spawn(process.execPath, [STAND_IN, hub.socket, hub.work], { cwd: hub.work, env: hub.env, stdio: ['pipe', 'pipe', 'ignore'] });
  tracked(child);
  const pending = new Map<number, (line: Obj) => void>();
  let n = 0;
  let buffer = '';
  child.stdin!.on('error', () => undefined);
  child.stdout!.setEncoding('utf8').on('data', (d: string) => {
    buffer += d;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const line = parsed(buffer.slice(0, i));
      buffer = buffer.slice(i + 1);
      if (typeof line?.n !== 'number') continue;
      const done = pending.get(line.n);
      pending.delete(line.n);
      done?.(line);
    }
  });
  child.once('exit', () => { for (const done of pending.values()) done({ failed: 'the agent stand-in exited' }); pending.clear(); });
  const send = (command: Obj, ms: number): Promise<Obj> => new Promise((resolve) => {
    const k = ++n;
    const timer = setTimeout(() => { pending.delete(k); resolve({ failed: `no reply within ${ms} ms` }); }, ms); // deadline: a call the hub never answers ends the wait for it
    pending.set(k, (line) => { clearTimeout(timer); resolve(line); });
    child.stdin!.write(`${JSON.stringify({ n: k, ...command })}\n`);
  });
  return { pid: child.pid!, open: () => send({ op: 'open' }, 30_000), call: (conn, method, params, ms) => send({ op: 'call', conn, method, params }, ms) };
}

function writeEntry(turn: Pick<Turn, 'transcript'>, entry: Obj): void {
  appendFileSync(turn.transcript, `${JSON.stringify(entry)}\n`);
}

function assistantSays(turn: Turn, text: string): void {
  writeEntry(turn, { type: 'assistant', promptId: turn.prompt, message: { model: 'claude-haiku-5-5', id: `msg_${randomUUID().slice(0, 12)}`, type: 'message', role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 2, output_tokens: 10 } } });
}

function typed(turn: Pick<Turn, 'transcript'>, text: string): string {
  const promptId = randomUUID();
  writeEntry(turn, { type: 'user', uuid: promptId, promptId, message: { role: 'user', content: text }, origin: { kind: 'human' }, promptSource: 'typed' });
  return promptId;
}

const payload = (turn: Pick<Turn, 'session' | 'transcript' | 'hub'>, event: string, extra: Obj = {}): Obj => ({ session_id: turn.session, transcript_path: turn.transcript, cwd: turn.hub.work, hook_event_name: event, ...extra });

const askArgs = (question: string, options: { id: string; label: string }[]): Obj => ({ kind: 'choice', question, options, recommended: null, steps: null, where: null, why: null, check: null, subject: null });

const TOPICS = ['header colour', 'footer font', 'button shape', 'logo size'];

export async function turnWithOpenAsks(hub: Hub, name: string, count: number): Promise<Turn> {
  const session = randomUUID();
  const folder = join(hub.home, '.claude', 'projects', 'work');
  mkdirSync(folder, { recursive: true });
  const transcript = join(folder, `${session}.jsonl`);
  writeFileSync(transcript, '');
  const agent = standIn(hub);
  const base = { hub, session, transcript };
  const started = await hook(hub, agent.pid, 'SessionStart', payload(base, 'SessionStart', { source: 'startup' }));
  if (started.ack === null || (started.ack as Obj)?.error !== undefined) throw Error(`BLOCKED: the hub refused ${name}'s SessionStart: ${shown(hub, started)}`);
  const text = `Settle the ${count} design questions for ${name}, then stop.`;
  const prompt = typed(base, text);
  await hook(hub, agent.pid, 'UserPromptSubmit', payload(base, 'UserPromptSubmit', { prompt: text, prompt_id: prompt }));
  const turn: Turn = { ...base, ppid: agent.pid, prompt, asks: [], agent };
  const tag = session.slice(0, 8);
  const drafted = TOPICS.slice(0, count).map((topic, i) => {
    const option = { id: `pick${i}${tag}`, label: `Pick ${i} for the ${topic} (${tag})` };
    return { question: `Which ${topic} for ${name} ${tag}?`, options: [{ id: `other${i}${tag}`, label: `Other ${i} for the ${topic} (${tag})` }, option], option, call: `toolu_${tag}${i}` };
  });
  for (const d of drafted) {
    writeEntry(turn, { type: 'assistant', promptId: prompt, message: { model: 'claude-haiku-5-5', id: `msg_${d.call}`, type: 'message', role: 'assistant', content: [{ type: 'tool_use', id: d.call, name: 'mcp__deep__deep_ask', input: askArgs(d.question, d.options) }], stop_reason: 'tool_use', usage: { input_tokens: 2, output_tokens: 10 } } });
    await hook(hub, agent.pid, 'PreToolUse', payload(turn, 'PreToolUse', { tool_name: 'mcp__deep__deep_ask', tool_input: askArgs(d.question, d.options), tool_use_id: d.call, prompt_id: prompt }));
  }
  let bound: Obj | undefined;
  for (const until = Date.now() + 20_000; !bound;) {
    const opened = await agent.open();
    if (opened.role === `mcp:${session}`) bound = opened;
    else if (Date.now() > until) throw Error(`BLOCKED: ${name}'s stand-in, the process its hooks name, did not bind to session ${session} as its deep tools within 20 s: ${shown(hub, opened)}`);
  }
  const replies = await Promise.all(drafted.map((d) => agent.call(Number(bound!.conn), 'mcp.call', { tool: 'deep_ask', arguments: askArgs(d.question, d.options) }, 150_000)));
  for (const [i, d] of drafted.entries()) {
    const result = replies[i]!.reply?.result;
    if (result?.status !== 'waiting' || typeof result.ask !== 'string') throw Error(`BLOCKED: ${name}'s deep_ask "${d.question}" must return still waiting with its ask, as an ask with no recommended option does: ${shown(hub, replies[i])}`);
    turn.asks.push({ id: String(result.ask).replace(/^ask:/, ''), question: d.question, option: d.option });
    writeEntry(turn, { type: 'user', promptId: prompt, message: { role: 'user', content: [{ tool_use_id: d.call, type: 'tool_result', content: JSON.stringify(result) }] } });
    await hook(hub, agent.pid, 'PostToolUse', payload(turn, 'PostToolUse', { tool_name: 'mcp__deep__deep_ask', tool_input: askArgs(d.question, d.options), tool_use_id: d.call, tool_response: result, prompt_id: prompt }));
  }
  return turn;
}

export function blockReason(fired: Fired): string | undefined {
  const out = parsed(String(fired.reply?.stdout ?? ''));
  return out?.decision === 'block' && typeof out.reason === 'string' ? out.reason : undefined;
}

function continued(turn: Turn, fired: Fired): void {
  const reason = blockReason(fired);
  if (reason !== undefined) writeEntry(turn, { type: 'user', promptId: turn.prompt, message: { role: 'user', content: `Stop hook feedback:\n${reason}` } });
}

function answer(hub: Hub, ask: Ask): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, 'inbox', 'answer', `ask:${ask.id}`, ask.option.id], { cwd: hub.work, env: hub.env, stdio: ['ignore', 'ignore', 'pipe'] });
    tracked(child);
    let stderr = '';
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
    child.once('exit', (code) => resolve({ code, stderr }));
  });
}

async function heldStopAnswered(turn: Turn, k: number, ask: Ask): Promise<Continuation> {
  assistantSays(turn, `I asked "${ask.question}"; I will wait for your answer.`);
  const firedAt = Date.now();
  let ended = false;
  const stopping = hook(turn.hub, turn.ppid, 'Stop', payload(turn, 'Stop', { stop_hook_active: k > 1, last_assistant_message: `I asked "${ask.question}"; I will wait for your answer.`, prompt_id: turn.prompt }));
  void stopping.then(() => { ended = true; }, () => { ended = true; });
  await Promise.race([stopping.then(() => undefined, () => undefined), timeUp(1500)]);
  const carries = [`ask:${ask.id}`, ask.option.label];
  if (ended) {
    const stop = await stopping;
    continued(turn, stop);
    return { k, kind: 'answer', carries, stop, endedBeforeAnswer: true, ask: ask.id };
  }
  const said = await answer(turn.hub, ask);
  if (said.code !== 0) throw Error(`BLOCKED: deep inbox answer ask:${ask.id} ${ask.option.id} exited ${said.code}: ${shown(turn.hub, said.stderr)}`);
  const answerExitedAfterMs = Date.now() - firedAt;
  const stop = await stopping;
  continued(turn, stop);
  return { k, kind: 'answer', carries, stop, endedBeforeAnswer: false, answerExitedAfterMs, ask: ask.id };
}

async function sentBackStop(turn: Turn, k: number): Promise<Continuation> {
  const reason = `Send-back ${k} of turn ${turn.prompt.slice(0, 8)}: the header test still fails.`;
  const planted = await control(turn.hub, 'test.send_back', { session: turn.session, reason });
  if (planted.result?.planted !== true) throw Error(`BLOCKED: test.send_back for session ${turn.session} was refused: ${shown(turn.hub, planted)}`);
  assistantSays(turn, `Stop ${k}: I ran the header test.`);
  const stop = await hook(turn.hub, turn.ppid, 'Stop', payload(turn, 'Stop', { stop_hook_active: k > 1, last_assistant_message: `Stop ${k}: I ran the header test.`, prompt_id: turn.prompt }));
  continued(turn, stop);
  return { k, kind: 'send-back', carries: [reason], stop, endedBeforeAnswer: false };
}

async function toolCall(turn: Turn): Promise<void> {
  const call = `toolu_${randomUUID().slice(0, 12)}`;
  const input = { command: 'npm test', description: 'Run the tests' };
  writeEntry(turn, { type: 'assistant', promptId: turn.prompt, message: { model: 'claude-haiku-5-5', id: `msg_${call}`, type: 'message', role: 'assistant', content: [{ type: 'tool_use', id: call, name: 'Bash', input }], stop_reason: 'tool_use', usage: { input_tokens: 2, output_tokens: 10 } } });
  const pre = await hook(turn.hub, turn.ppid, 'PreToolUse', payload(turn, 'PreToolUse', { tool_name: 'Bash', tool_input: input, tool_use_id: call, prompt_id: turn.prompt }));
  if (pre.ack === null) throw Error(`BLOCKED: the hub took no PreToolUse for the tool call: ${shown(turn.hub, pre)}`);
  const response = { stdout: '1 failing', stderr: '', interrupted: false };
  writeEntry(turn, { type: 'user', promptId: turn.prompt, message: { role: 'user', content: [{ tool_use_id: call, type: 'tool_result', content: response.stdout }] } });
  await hook(turn.hub, turn.ppid, 'PostToolUse', payload(turn, 'PostToolUse', { tool_name: 'Bash', tool_input: input, tool_use_id: call, tool_response: response, prompt_id: turn.prompt }));
}

export const PATTERN: Kind[] = ['answer', 'send-back', 'answer', 'send-back', 'answer', 'send-back', 'answer', 'send-back', 'send-back'];

export async function nineContinuations(hub: Hub, name: string, toolCallAfter?: number): Promise<Run> {
  const turn = await turnWithOpenAsks(hub, name, PATTERN.filter((k) => k === 'answer').length);
  const asks = [...turn.asks];
  const continuations: Continuation[] = [];
  let logBeforeNinth = 0;
  for (const [i, kind] of PATTERN.entries()) {
    const k = i + 1;
    if (k === PATTERN.length) logBeforeNinth = Math.max(0, ...(await eventsOf(hub)).map((e) => Number(e.log_pos)));
    continuations.push(kind === 'answer' ? await heldStopAnswered(turn, k, asks.shift()!) : await sentBackStop(turn, k));
    if (toolCallAfter === k) await toolCall(turn);
  }
  const text = 'Next, the footer.';
  const prompt = typed(turn, text);
  const next = await hook(hub, turn.ppid, 'UserPromptSubmit', payload(turn, 'UserPromptSubmit', { prompt: text, prompt_id: prompt }));
  return { turn, continuations, logBeforeNinth, next };
}

export function wentBack(c: Continuation): boolean {
  const reason = blockReason(c.stop);
  return reason !== undefined && c.carries.every((part) => reason.includes(part));
}

export async function heldOutWithNothingAnswered(hub: Hub, session: string): Promise<boolean> {
  return (await eventsOf(hub)).some((e) => e.kind === 'session.reading' && sessionOf(e) === session && /nothing was answered, so the hold ended/.test(readingText(e)));
}

export const nextPromptCarries = (fired: Fired, text: string): boolean => String(fired.reply?.stdout ?? '').includes(text);
