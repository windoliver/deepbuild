import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { AGENT, childEnv, CLI, control, DEEP_HOOK, DEFAULT_RULES, NODE, own, parseObject, REPO, req, run, settle, SETTINGS, shown, tempDir, type Draft, type Ev, type Hub, type Line, type Ran, type World } from '../29/h-d.ts';

export const PROMPT = 'Make the receipt show the cart total of $18.01.';
export const LATER = 'What does the receipt show now?';
export const QUESTION = 'Shall I also update the receipt template?';
export const TYPECHECK = '.deepbuild/checks/typecheck.sh';
export const JOURNEY = '.deepbuild/checks/journey.sh';
export const REPRO = '.deepbuild/checks/repro.sh';
export const UNIT = '.deepbuild/checks/unit.sh';
export const SPEC = '.deepbuild/done.yaml';
export const HOLDS = JSON.stringify({ rule: 'answers-nothing', proceed: [] });
export const proceeds = (question: string): string => JSON.stringify({ rule: 'R-go-on', proceed: [question] });

const nodeCheck = (js: string): string => `#!/bin/sh\nnode -e "${js}"\n`;
const reads = "const s=require('fs').readFileSync('src/cart.ts','utf8');";
export const TYPECHECK_BYTES = nodeCheck(`${reads}process.exit(s.includes('BROKEN')?1:0)`);
export const REPRO_BYTES = nodeCheck(`${reads}process.exit(s.includes('18.01')?0:1)`);
export const delayed = (ms: number, passesWith: string): string => nodeCheck(`${reads}setTimeout(function(){process.exit(s.includes('${passesWith}')?0:1)},${ms})`);

export interface Checks { journey: string; unit?: string }
export interface Plan { repro?: boolean; unit?: boolean; journeyMs?: number; journeyDeadlineMs?: number }

export function draft(o: Plan = {}): Draft {
  const journeyMs = o.journeyMs ?? 300_000;
  const requirements = [
    { ...req('R1', 'The cart type-checks', { check: TYPECHECK, on_base: 'passes', depth: 'unit' }), expected_ms: 1000 },
    { ...req('R2', 'The receipt shows the cart total through checkout', { check: JOURNEY, on_base: 'passes', depth: 'integration' }), expected_ms: journeyMs, ...(o.journeyDeadlineMs ? { deadline_ms: o.journeyDeadlineMs } : {}) },
    ...(o.repro ? [{ ...req('R3', 'The receipt shows $18.01 for the cart', { check: REPRO, on_base: 'fails', depth: 'unit' }), expected_ms: 1000 }] : []),
    ...(o.unit ? [{ ...req('R4', 'The cart total is fixed in the unit tests', { check: UNIT, on_base: 'passes', depth: 'unit' }), expected_ms: 20_000 }] : []),
  ];
  return { ask: PROMPT, requirements, deliverables: ['src/cart.ts'], budget: null };
}

export function git(home: string, cwd: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}

export function cartWorld(plan: Plan, checks: Checks, o: { spec?: string } = {}): World {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS }, null, 2)}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const repo = join(tmp, 'repo');
  mkdirSync(join(repo, 'src'), { recursive: true });
  mkdirSync(join(repo, '.deepbuild', 'checks'), { recursive: true });
  writeFileSync(join(repo, 'src', 'cart.ts'), "export const total = '$18.00';\n");
  const files: Record<string, string> = { [TYPECHECK]: TYPECHECK_BYTES, [REPRO]: REPRO_BYTES, [JOURNEY]: checks.journey, ...(checks.unit ? { [UNIT]: checks.unit } : {}) };
  for (const [path, body] of Object.entries(files)) writeFileSync(join(repo, path), body, { mode: 0o755 });
  if (o.spec !== undefined) writeFileSync(join(repo, SPEC), o.spec);
  writeFileSync(join(repo, 'package.json'), `${JSON.stringify({ name: 'shop', version: '1.0.0', scripts: { test: 'node -e 0' } }, null, 2)}\n`);
  git(tmp, repo, ['init', '-q', '-b', 'main']);
  git(tmp, repo, ['add', '.']);
  git(tmp, repo, ['commit', '-q', '-m', 'base']);
  const base = git(tmp, repo, ['rev-parse', 'HEAD']);
  const drafts = join(tmp, 'drafts.json');
  writeFileSync(drafts, `${JSON.stringify({ drafts: [draft(plan)] }, null, 2)}\n`);
  const work = join(tmp, 'work.json');
  writeFileSync(work, `${JSON.stringify({ readings: [] }, null, 2)}\n`);
  return { tmp, home, root, repo: realpathSync(repo), confirm, drafts, work, base };
}

export async function startHubWith(w: World, extra: Record<string, string> = {}): Promise<Hub> {
  const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DRAFTS: w.drafts, DEEP_HUB_TEST_WORK: w.work, ...extra });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  let bound: NodeJS.Timeout | undefined;
  const ready = await Promise.race([
    new Promise<Line | undefined>((resolve) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) resolve(parseObject(out.split('\n')[0]!));
      });
    }),
    exit.then(() => undefined),
    new Promise<undefined>((resolve) => { bound = setTimeout(() => resolve(undefined), 120_000); }), // deadline: a hub that never prints its ready line is BLOCKED below, not a hang
  ]);
  clearTimeout(bound);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), home: w.home, root: w.root, child, exit, readyAt: Date.now(), clock: undefined, plant: undefined, stderr: () => err };
}

export const RETIRED_SPEC = 'checks:\n  retired: { type: command, run: "node -e 0" }\n';

export async function approveRepo(hub: Hub, w: World): Promise<void> {
  const said = await control(hub, 'box.say', { words: `stop checking retired in ${basename(w.repo)}`, repo: w.repo });
  if (typeof said.ask !== 'string') throw Error(`BLOCKED: the box drafted no change to ${SPEC}: ${JSON.stringify(said).slice(0, 600)}`);
  const answered = await run(NODE, [CLI, 'inbox', 'answer', said.ask, 'apply'], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: 120_000 });
  if (answered.code !== 0) throw Error(`BLOCKED: your answer "apply" to ${said.ask} was not taken: ${shown(answered)}`);
  const events = await settle(hub, (ev) => ev.some((e) => e.kind === 'decision.created' && String(e.data.answer ?? '').startsWith('approved in')), 60_000);
  if (!events.some((e) => e.kind === 'decision.created' && String(e.data.answer ?? '').startsWith('approved in'))) throw Error(`BLOCKED: no approved revision of ${SPEC} was kept for the repo after ${said.ask} was answered`);
  git(w.tmp, w.repo, ['add', SPEC]);
  git(w.tmp, w.repo, ['commit', '-q', '-m', 'Stop checking retired']);
}

const bare = (claim: unknown): string => String(claim ?? '').replace(/^claim:/, '');
const startedOn = (events: readonly Ev[], check: string, claim: string): Set<unknown> =>
  new Set(events.filter((e) => e.kind === 'run.started' && e.data.check === check && bare(e.data.claim) === bare(claim)).map((e) => e.data.run));
export const runsOf = (events: readonly Ev[], kind: 'run.started' | 'run.finished', check: string, claim?: string): Ev[] => {
  const of = claim === undefined ? undefined : startedOn(events, check, claim);
  return events.filter((e) => e.kind === kind && e.data.check === check && (of === undefined || of.has(e.data.run)));
};
export const claimOfRun = (events: readonly Ev[], run: unknown): string => bare(events.find((e) => e.kind === 'run.started' && e.data.run === run)?.data.claim);
export const claimsOf = (events: readonly Ev[], session: string): string[] => events.filter((e) => e.kind === 'claim.made' && e.session === session).map((e) => e.id);

class HookAgent {
  private n = 0;
  private buffer = '';
  private readonly pending = new Map<number, (r: Ran) => void>();
  private readonly child: ChildProcess;
  constructor(w: World) {
    this.child = spawn(NODE, [AGENT, DEEP_HOOK], { cwd: w.tmp, env: childEnv(w.home), stdio: ['pipe', 'pipe', 'ignore'] });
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

export class CodexSession {
  readonly id = randomUUID();
  readonly cwd: string;
  readonly rollout: string;
  private turn: string | undefined;
  private ordinal = 0;
  private readonly agent: HookAgent;
  constructor(readonly w: World) {
    this.cwd = w.repo;
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    this.rollout = join(w.home, '.codex', 'sessions', ...day.split('-'), `rollout-${now.toISOString().slice(0, 19).replace(/:/g, '-')}-${this.id}.jsonl`);
    mkdirSync(dirname(this.rollout), { recursive: true });
    writeFileSync(this.rollout, '');
    this.line('session_meta', { session_id: this.id, id: this.id, timestamp: now.toISOString(), cwd: this.cwd, runtime_workspace_roots: [this.cwd], originator: 'codex_exec', cli_version: '0.160.0', source: 'exec', thread_source: 'user', model_provider: 'openai', history_mode: 'paginated' });
    this.agent = new HookAgent(w);
  }
  private line(type: string, payload: Line): void {
    appendFileSync(this.rollout, `${JSON.stringify({ timestamp: new Date().toISOString(), ordinal: this.ordinal++, type, payload })}\n`);
  }
  private event(payload: Line): void { this.line('event_msg', payload); }
  hook(event: string, fields: Line = {}, timeoutMs = 150_000): Promise<Ran> {
    const body: Line = { session_id: this.id, ...(this.turn && event !== 'SessionStart' ? { turn_id: this.turn } : {}), transcript_path: this.rollout, cwd: this.cwd, hook_event_name: event, model: 'gpt-reserve', permission_mode: 'bypassPermissions', ...fields };
    return this.agent.run(['codex', event], this.cwd, JSON.stringify(body), timeoutMs);
  }
  async start(): Promise<void> {
    const r = await this.hook('SessionStart', { source: 'startup' });
    if (r.code !== 0) throw Error(`BLOCKED: Codex's SessionStart hook must end with exit 0: ${shown(r)}`);
  }
  async typed(text: string): Promise<Ran> {
    this.turn = randomUUID();
    this.event({ type: 'task_started', turn_id: this.turn, root_turn_id: this.turn, started_at: Math.floor(Date.now() / 1000), model_context_window: 258400, collaboration_mode_kind: 'default' });
    this.line('turn_context', { turn_id: this.turn, root_turn_id: this.turn, cwd: this.cwd, workspace_roots: [this.cwd], approval_policy: 'never', sandbox_policy: { type: 'workspace-write', network_access: false } });
    this.line('response_item', { type: 'message', id: `msg_${randomBytes(8).toString('hex')}`, role: 'user', content: [{ type: 'input_text', text }] });
    const r = await this.hook('UserPromptSubmit', { prompt: text });
    if (r.code !== 0 && r.code !== 2) throw Error(`BLOCKED: Codex's UserPromptSubmit hook must end with exit 0: ${shown(r)}`);
    return r;
  }
  async patch(file: string, from: string, to: string): Promise<void> {
    const path = join(this.cwd, file);
    const before = readFileSync(path, 'utf8');
    const after = before.replace(from, to);
    const patch = `*** Begin Patch\n*** Update File: ${path}\n@@\n${before.trimEnd().split('\n').map((l) => `-${l}`).join('\n')}\n${after.trimEnd().split('\n').map((l) => `+${l}`).join('\n')}\n*** End Patch`;
    const id = `exec-${randomUUID()}`;
    const call = `call_${randomBytes(16).toString('hex')}`;
    this.line('response_item', { type: 'custom_tool_call', id: `ctc_${randomBytes(12).toString('hex')}`, status: 'completed', call_id: call, name: 'apply_patch', input: patch });
    const pre = await this.hook('PreToolUse', { tool_name: 'apply_patch', tool_input: { command: patch }, tool_use_id: id });
    const said = parseObject(pre.stdout.trim());
    if (pre.code !== 0 || said?.hookSpecificOutput?.permissionDecision === 'deny' || said?.decision === 'block') throw Error(`BLOCKED: the patch of ${file} must be allowed: ${shown(pre)}`);
    writeFileSync(path, after);
    this.event({ type: 'item_completed', thread_id: this.id, turn_id: this.turn, item: { type: 'FileChange', id, changes: { [path]: { type: 'update' } }, status: 'completed' } });
    const response = `Exit code: 0\nWall time: 0 seconds\nOutput:\nSuccess. Updated the following files:\nM ${path}\n`;
    this.line('response_item', { type: 'custom_tool_call_output', id: `ctco_${randomBytes(12).toString('hex')}`, call_id: call, output: [{ type: 'input_text', text: response }] });
    const post = await this.hook('PostToolUse', { tool_name: 'apply_patch', tool_input: { command: patch }, tool_response: response, tool_use_id: id });
    if (post.code !== 0) throw Error(`BLOCKED: Codex's PostToolUse hook must end with exit 0: ${shown(post)}`);
  }
  stop(words: string): Promise<Ran> {
    const id = `msg_${randomBytes(12).toString('hex')}`;
    this.event({ type: 'item_completed', thread_id: this.id, turn_id: this.turn, item: { type: 'AgentMessage', id, content: [{ type: 'Text', text: words }], phase: 'final_answer' } });
    this.line('response_item', { type: 'message', id, role: 'assistant', content: [{ type: 'output_text', text: words }], phase: 'final_answer' });
    this.event({ type: 'task_complete', turn_id: this.turn, last_agent_message: words });
    return this.hook('Stop', { stop_hook_active: false, last_assistant_message: words });
  }
}

export async function lockedAfter(hub: Hub, who: string): Promise<Ev[]> {
  const events = await settle(hub, (ev) => ev.some((e) => e.kind === 'definition.locked'), 120_000);
  if (!events.some((e) => e.kind === 'definition.locked')) throw Error(`BLOCKED: ${who} the definition for "${PROMPT}" never locked: ${events.filter((e) => e.kind.startsWith('definition.')).map((e) => e.kind).join(', ') || 'no definition event'}`);
  return events;
}
