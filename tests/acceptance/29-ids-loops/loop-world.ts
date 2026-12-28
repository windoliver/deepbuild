import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import {
  AGENT, CLI, DEEP_HOOK, answer, settle, shown, DEFAULT_RULES, NODE, REPO, SETTINGS, allEvents, childEnv, control, own, parseObject, req, sleep, tempDir,
  type Draft, type Ev, type Hub, type Line, type Ran, type World,
} from '../29/h-d.ts';

export const CART = 'src/cart.ts';
export const FAST_A = '.deepbuild/checks/cart-total.mjs';
export const FAST_B = '.deepbuild/checks/cart-tax.mjs';
export const JOURNEY = '.deepbuild/checks/journey-checkout.mjs';
export const LONG = '.deepbuild/checks/journey-nightly.mjs';
export const SPEC_FILE = '.deepbuild/done.yaml';
export const RETIRED = 'lint';
export const SPEC = `claims:\n  done:\n    checks: [${RETIRED}]\nchecks:\n  ${RETIRED}: { type: command, run: "true" }\n`;
const APPROVAL_MS = 120_000;
export const ASK = 'make the cart total include tax';
export const FAST_MS = 2_000;
export const JOURNEY_MS = 300_000;
export const LONG_MS = 20 * 60_000;
export const GRACE_MS = 60_000;

export const cartAt = (marker: string): string => `export const version = '${marker}';\nexport const total = (net: number): number => net * 1.2;\n`;

export interface LoopWorldOptions {
  failOn?: string;
  journeySleepS?: number;
  long?: boolean;
}

export function loopWorld(o: LoopWorldOptions = {}): World {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(join(home, '.codex', 'sessions'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS }, null, 2)}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const repo = join(tmp, 'repo');
  mkdirSync(join(repo, 'src'), { recursive: true });
  mkdirSync(join(repo, '.deepbuild', 'checks'), { recursive: true });
  writeFileSync(join(repo, CART), cartAt('base'));
  const reads = "import { readFileSync } from 'node:fs';\nconst cart = readFileSync('src/cart.ts', 'utf8');";
  writeFileSync(join(repo, FAST_A), `${reads}\nprocess.exit(cart.includes('total') ? 0 : 1);\n`);
  writeFileSync(join(repo, FAST_B), `${reads}\nprocess.exit(cart.includes('1.2') ? 0 : 1);\n`);
  const fail = o.failOn ? `if (cart.includes(${JSON.stringify(`'${o.failOn}'`)})) { console.log(${JSON.stringify(`checkout shows no tax line on ${o.failOn}`)}); process.exit(1); }` : '';
  writeFileSync(join(repo, JOURNEY), `${reads}\nsetTimeout(() => { ${fail} process.exit(0); }, ${(o.journeySleepS ?? 1) * 1000});\n`);
  writeFileSync(join(repo, LONG), `${reads}\nsetTimeout(() => process.exit(cart.includes('total') ? 0 : 1), 1000);\n`);
  writeFileSync(join(repo, SPEC_FILE), SPEC);
  writeFileSync(join(repo, 'package.json'), `${JSON.stringify({ name: 'shop', version: '1.0.0', scripts: { test: 'node -e 0' } }, null, 2)}\n`);
  git(tmp, repo, ['init', '-q', '-b', 'main']);
  git(tmp, repo, ['add', '.']);
  git(tmp, repo, ['commit', '-q', '-m', 'base']);
  const base = git(tmp, repo, ['rev-parse', 'HEAD']);
  const committed = git(tmp, repo, ['show', `${base}:${SPEC_FILE}`]);
  if (committed !== SPEC.trim()) throw Error(`BLOCKED: the base commit ${base} must hold the spec as ${SPEC_FILE}: it holds ${JSON.stringify(committed)}`);
  const checks = { on_base: 'passes' as const, depth: 'integration' };
  const run = (check: string) => ({ check, command: `node ${check}` });
  const requirements = [
    req('R1', `${ASK}: the total is computed`, { ...checks, ...run(FAST_A), expected_ms: FAST_MS, deadline_ms: 30_000 } as Partial<Draft['requirements'][number]>),
    req('R2', `${ASK}: tax is added`, { ...checks, ...run(FAST_B), expected_ms: FAST_MS, deadline_ms: 30_000 } as Partial<Draft['requirements'][number]>),
    req('R3', `${ASK}: checkout shows the taxed total`, { ...checks, depth: 'journey', ...run(JOURNEY), expected_ms: JOURNEY_MS, deadline_ms: JOURNEY_MS } as Partial<Draft['requirements'][number]>),
    ...(o.long ? [req('R4', `${ASK}: the nightly journey holds`, { ...checks, depth: 'journey', ...run(LONG), expected_ms: LONG_MS, deadline_ms: LONG_MS } as Partial<Draft['requirements'][number]>)] : []),
  ];
  codexSetUp(root, join(home, '.codex'));
  const drafts = join(tmp, 'drafts.json');
  writeFileSync(drafts, `${JSON.stringify({ drafts: [{ ask: ASK, requirements, deliverables: [CART], budget: null }] }, null, 2)}\n`);
  const work = join(tmp, 'work.json');
  writeFileSync(work, `${JSON.stringify({ readings: [] }, null, 2)}\n`);
  return { tmp, home, root, repo: realpathSync(repo), confirm, drafts, work, base };
}
const CODEX_EVENTS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUse', 'PreCompact', 'PostCompact', 'SubagentStart', 'SubagentStop', 'Stop', 'Interrupt', 'SessionEnd'];
const CODEX_STOP_TIMEOUT_S = 45 * 60;
function codexSetUp(root: string, codexHome: string): void {
  const entry = (event: string) => ({ type: 'command', command: `exec '${DEEP_HOOK}' codex ${event}`, ...(event === 'Stop' ? { timeout: CODEX_STOP_TIMEOUT_S } : {}) });
  writeFileSync(join(codexHome, 'hooks.json'), `${JSON.stringify({ hooks: Object.fromEntries(CODEX_EVENTS.map((e) => [e, [{ hooks: [entry(e)] }]])) }, null, 2)}\n`);
  writeFileSync(join(root, 'codex-hooks.json'), `${JSON.stringify({ hooks: Object.fromEntries(CODEX_EVENTS.map((e) => [e, { hooks: [entry(e)] }])), home: codexHome }, null, 2)}\n`);
}
function git(tmp: string, cwd: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}

export const SORTER = JSON.stringify({ rule: 'answers-nothing', proceed: [] });
export interface LoopHub extends Hub { stepped: number }
export async function trustRepo(w: World): Promise<void> {
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openTrust } = await import('../../../packages/extension-host/src/index.ts');
  const record = await openRecord({ path: join(w.root, 'ledger.db'), now: Date.now });
  try {
    const trust = await openTrust({ record, now: Date.now });
    await trust.answer({ writer: 'app', actor: 'you', scope: 'you' }, w.repo, true);
  } finally {
    await record.close();
  }
}
export async function startLoopHub(w: World, plant?: string): Promise<LoopHub> {
  await trustRepo(w);
  const env = childEnv(w.home, {
    DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DRAFTS: w.drafts, DEEP_HUB_TEST_WORK: w.work,
    DEEP_HUB_TEST_CLOCK_STEPS: '1', DEEP_HUB_TEST_CORES: '4', DEEP_HUB_PLANT: plant,
    DEEP_HUB_TEST_SORTER: SORTER,
    CODEX_HOME: join(w.home, '.codex'),
  });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  const ready = await Promise.race([
    new Promise<Line | undefined>((resolve) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => { out += d; if (out.includes('\n')) resolve(parseObject(out.split('\n')[0]!)); });
    }),
    exit.then(() => undefined),
    new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 120_000)), // deadline: a hub not ready in two minutes is BLOCKED
  ]);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  const hub: LoopHub = { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), home: w.home, root: w.root, child, exit, readyAt: Date.now(), clock: undefined, plant, stderr: () => err, stepped: 0 };
  await approveSpec(w, hub);
  return hub;
}
const doneList = (): RegExp => /claims:\s*\n\s*done:\s*\n\s*checks:\s*\[([^\]]*)\]/;
async function approveSpec(w: World, hub: LoopHub): Promise<void> {
  const words = `stop checking ${RETIRED} in ${basename(w.repo)}`;
  let said: Line;
  try {
    said = await control(hub, 'box.say', { words, repo: w.repo }, APPROVAL_MS);
  } catch (error) {
    throw Error(`BLOCKED: the box must take "${words}": ${error instanceof Error ? error.message : String(error)}`);
  }
  const card = (await allEvents(hub)).find((e) => e.kind === 'ask.created' && `ask:${e.id}` === said.ask);
  if (!card) throw Error(`BLOCKED: the box must answer "${words}" with a proposed change's ask: ${JSON.stringify(said)}`);
  const answered = await answer(w, card, 'apply');
  if (answered.code !== 0) throw Error(`BLOCKED: the approval of "${words}" must be taken: ${shown(answered)}`);
  const approved = (): boolean => {
    const text = readFileSync(join(w.repo, SPEC_FILE), 'utf8');
    return text !== SPEC && !(doneList().exec(text)?.[1] ?? '').split(',').map((name) => name.trim()).includes(RETIRED);
  };
  await settle(hub, approved, APPROVAL_MS);
  if (!approved()) throw Error(`BLOCKED: the approved spec must be written without ${RETIRED}: ${readFileSync(join(w.repo, SPEC_FILE), 'utf8')}; hub ${hub.stderr().slice(-600)}`);
}
export async function step(hub: LoopHub, ms: number): Promise<void> {
  await control(hub, 'test.clock', { advance_ms: ms });
  hub.stepped += ms;
}
export const hubNow = (hub: LoopHub): number => Date.now() + hub.stepped;

export const ofSession = (events: readonly Ev[], session: string): Ev[] => events.filter((e) => e.session === session);
export const promptsOf = (events: readonly Ev[], session: string): Ev[] => events.filter((e) => e.kind === 'user.ask' && e.session === session);
export const claimsOf = (events: readonly Ev[], session: string): { claim: string; commit: string; pos: number }[] =>
  events.filter((e) => e.kind === 'claim.made' && e.session === session).map((e) => ({ claim: `claim:${e.id}`, commit: String(e.data.commit), pos: e.log_pos }));
export function claimIn(events: readonly Ev[], session: string, from: number, to = Infinity): { claim: string; commit: string; pos: number } | undefined {
  return claimsOf(events, session).filter((c) => c.pos > from && c.pos < to).at(-1);
}
export const runsOf = (events: readonly Ev[], check: string): Ev[] => events.filter((e) => e.kind === 'run.started' && e.data.check === check);
export const finishedOf = (events: readonly Ev[], run: string): Ev | undefined => events.find((e) => e.kind === 'run.finished' && (e.subject === run || e.data.run === run));
export const heldOf = (events: readonly Ev[], claim: string, check: string): Ev | undefined =>
  events.filter((e) => e.kind === 'check.held' && e.data.claim === claim && e.data.check === check).at(-1);
export const stopHeld = (events: readonly Ev[], claim: string): Ev[] => events.filter((e) => e.kind === 'stop.held' && e.data.claim === claim);
export async function waitFor(hub: Hub, done: (events: Ev[]) => boolean, timeoutMs = 30_000): Promise<Ev[]> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const events = await allEvents(hub);
    if (done(events)) return events;
    await sleep(250); // deadline: paces a poll of the record, bounded by Date.now() < deadline
  }
  return allEvents(hub);
}

class Process {
  private n = 0;
  private buffer = '';
  private readonly pending = new Map<number, (r: Ran) => void>();
  readonly child: ChildProcess;
  constructor(w: World) {
    this.child = spawn(NODE, [AGENT, DEEP_HOOK], { cwd: w.tmp, env: childEnv(w.home, { CODEX_HOME: join(w.home, '.codex') }), stdio: ['pipe', 'pipe', 'ignore'] });
    own(this.child.pid);
    this.child.stdin!.on('error', () => undefined);
    this.child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = parseObject(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
        if (!line || typeof line.n !== 'number') continue;
        if ('pid' in line && !('code' in line)) { own(Number(line.pid)); continue; }
        const done = this.pending.get(line.n);
        this.pending.delete(line.n);
        done?.(line as unknown as Ran);
      }
    });
  }
  run(args: readonly string[], cwd: string, input: string, timeoutMs: number): Promise<Ran> {
    const n = ++this.n;
    return new Promise((resolve) => {
      this.pending.set(n, resolve);
      this.child.stdin!.write(`${JSON.stringify({ n, args, cwd, input, timeoutMs })}\n`);
    });
  }
}

const GOAL_TEXT = '<codex_internal_context source="goal">\nContinue working toward the active thread goal.\n</codex_internal_context>';

export class CodexSession {
  readonly id = randomUUID();
  readonly transcript: string;
  readonly cwd: string;
  private readonly proc: Process;
  private ordinal = 0;
  turn: string | undefined;
  readonly hooks: { event: string; ran: Ran; at: number }[] = [];
  constructor(readonly w: World) {
    this.cwd = w.repo;
    this.transcript = join(w.home, '.codex', 'sessions', '2026', '12', '27', `rollout-2026-12-27T00-00-00-${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
    this.proc = new Process(w);
    this.entry('session_meta', { session_id: this.id, id: this.id, timestamp: new Date().toISOString(), cwd: this.cwd, originator: 'codex-tui', cli_version: '0.160.0', source: 'cli', thread_source: 'user', model_provider: 'openai' });
  }
  entry(type: string, payload: Line): void {
    writeFileSync(this.transcript, `${JSON.stringify({ timestamp: new Date().toISOString(), ordinal: this.ordinal++, type, payload })}\n`, { flag: 'a' });
  }
  async hook(event: string, fields: Line = {}, timeoutMs = 150_000): Promise<Ran> {
    const body: Line = { session_id: this.id, ...(this.turn && event !== 'SessionStart' ? { turn_id: this.turn } : {}), transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, model: 'gpt-reserve', permission_mode: 'bypassPermissions', ...fields };
    const ran = await this.proc.run(['codex', event], this.cwd, JSON.stringify(body), timeoutMs);
    this.hooks.push({ event, ran, at: Date.now() });
    return ran;
  }
  async start(): Promise<void> {
    const r = await this.hook('SessionStart', { source: 'startup' });
    if (r.code !== 0) throw Error(`BLOCKED: Codex's SessionStart hook must end with exit 0: exit ${r.code}, ${r.stderr.slice(0, 400)}`);
  }
  private open(text: string): void {
    this.turn = randomUUID();
    this.entry('event_msg', { type: 'task_started', turn_id: this.turn, started_at: Math.floor(Date.now() / 1000) });
    this.entry('turn_context', { turn_id: this.turn, cwd: this.cwd, approval_policy: 'never' });
    this.entry('response_item', { type: 'message', id: `msg_${randomBytes(8).toString('hex')}`, role: 'user', content: [{ type: 'input_text', text }] });
  }
  async typed(text: string): Promise<Ran> {
    this.open(text);
    const r = await this.hook('UserPromptSubmit', { prompt: text });
    if (r.code !== 0 && r.code !== 2) throw Error(`BLOCKED: Codex's UserPromptSubmit hook must end with exit 0: exit ${r.code}, ${r.stderr.slice(0, 400)}`);
    return r;
  }
  async heartbeat(automation: string): Promise<Ran> {
    const text = `<heartbeat>\n  <automation_id>${automation}</automation_id>\n  <current_time_iso>${new Date().toISOString()}</current_time_iso>\n  <instructions>\nKeep the cart's checkout green.\n  </instructions>\n</heartbeat>`;
    return this.typed(text);
  }
  continuation(): void {
    this.open(GOAL_TEXT);
  }
  async goal(tool: 'create_goal' | 'update_goal', status: string): Promise<void> {
    const call = `call_${randomBytes(12).toString('hex')}`;
    const id = `exec-${randomUUID()}`;
    const input = tool === 'create_goal' ? { objective: ASK } : { status };
    this.entry('response_item', { type: 'custom_tool_call', status: 'completed', call_id: call, name: 'exec', input: `const r = await tools.${tool}(${JSON.stringify(input)});\ntext(r);\n` });
    await this.hook('PreToolUse', { tool_name: tool, tool_input: input, tool_use_id: id });
    const output = JSON.stringify({ goal: { threadId: this.id, objective: ASK, status } });
    this.entry('response_item', { type: 'custom_tool_call_output', call_id: call, output: [{ type: 'input_text', text: 'Script completed\nOutput:\n' }, { type: 'input_text', text: output }] });
    await this.hook('PostToolUse', { tool_name: tool, tool_input: input, tool_response: output, tool_use_id: id });
  }
  async editCart(marker: string): Promise<void> {
    const path = join(this.cwd, CART);
    const before = readFileSync(path, 'utf8').split('\n')[0]!;
    const after = cartAt(marker).split('\n')[0]!;
    const tool_input = { command: `*** Begin Patch\n*** Update File: ${path}\n@@\n-${before}\n+${after}\n*** End Patch` };
    const id = `exec-${randomUUID()}`;
    const pre = await this.hook('PreToolUse', { tool_name: 'apply_patch', tool_input, tool_use_id: id });
    if (pre.code === 2 || /"(deny|block)"/.test(pre.stdout)) throw Error(`BLOCKED: the apply_patch of ${CART} must be allowed: ${pre.stdout.slice(0, 400)} ${pre.stderr.slice(0, 400)}`);
    writeFileSync(path, cartAt(marker));
    await this.hook('PostToolUse', { tool_name: 'apply_patch', tool_input, tool_response: `Exit code: 0\nOutput:\nSuccess. Updated the following files:\nM ${path}\n`, tool_use_id: id });
  }
  async shell(command: string, response: string): Promise<{ allowed: boolean; pre: Ran }> {
    const id = `exec-${randomUUID()}`;
    const pre = await this.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command }, tool_use_id: id });
    const allowed = pre.code === 0 && !/"(deny|block|ask)"/.test(pre.stdout);
    if (allowed) await this.hook('PostToolUse', { tool_name: 'Bash', tool_input: { command }, tool_response: response, tool_use_id: id });
    return { allowed, pre };
  }
  async mcp(tool: string, args: Line, timeoutMs = 60_000): Promise<Line | undefined> {
    const id = `exec-${randomUUID()}`;
    await this.hook('PreToolUse', { tool_name: `mcp__deep__${tool}`, tool_input: args, tool_use_id: id });
    const lines = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'codex-mcp-client', version: '0.160.0' } } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: tool, arguments: args } },
    ].map((l) => JSON.stringify(l)).join('\n');
    const ran = await this.proc.run(['mcp'], this.cwd, `${lines}\n`, timeoutMs);
    const reply = ran.stdout.split('\n').map(parseObject).find((l) => l?.id === 2);
    const result = reply?.result as Line | undefined;
    await this.hook('PostToolUse', { tool_name: `mcp__deep__${tool}`, tool_input: args, tool_response: result ?? {}, tool_use_id: id });
    return result;
  }
  async stop(words: string): Promise<Ran> {
    this.entry('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: words }], phase: 'final_answer' });
    this.entry('event_msg', { type: 'task_complete', turn_id: this.turn, last_agent_message: words });
    return this.hook('Stop', { stop_hook_active: false, last_assistant_message: words });
  }
}

export function heartbeatAutomation(w: World, thread: string, id: string, minutes: number, lastRunAt: number): void {
  const dir = join(w.home, '.codex', 'automations', id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'automation.toml'), [`id = "${id}"`, 'kind = "heartbeat"', `name = "Cart beat"`, `target_thread_id = "${thread}"`, 'status = "ACTIVE"', `rrule = "FREQ=MINUTELY;INTERVAL=${minutes}"`, `created_at = ${lastRunAt}`, `last_run_at = ${lastRunAt}`, ''].join('\n'));
}

export function replyOf(r: Ran): { block: boolean; text: string } {
  const out = parseObject(r.stdout.trim());
  const block = r.code === 2 || out?.decision === 'block';
  return { block, text: [out?.reason, out?.systemMessage, out?.message, r.code === 2 ? r.stderr : undefined].filter((x): x is string => typeof x === 'string').join('\n') };
}
