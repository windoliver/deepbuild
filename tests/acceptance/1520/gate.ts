// AC6's world: a timing check run by the gate on a session's claim. A Claude Code session is played through the real
// deep-hook binary as the child of a stand-in agent process (fixtures/agent.mjs); its ask's definition is handed to the
// kernel (DEEP_HUB_TEST_DRAFTS) with one requirement checked by a timing check (`timing: true`, #352); its turn writes
// the deliverable and stops, and the gate runs the check on the stop's claim. The machine's load the hub reads is
// DEEP_HUB_TEST_LOAD, held at 0.5 on 4 cores (DEEP_HUB_TEST_CORES), so no run here is ever under load and only the
// sleep can set one aside. Adapted from tests/acceptance/352/helpers.ts (same repo, same license); kept here so a
// redraft of 352 never moves this suite.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLI, DEEP_HOOK, NODE, REPO, childEnv, own, startHub, tempDir, type Hub, type Line, type Ran } from './helpers.ts';

const AGENT = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));
const COVERED = ((JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions).at(-1)!;

export interface Requirement { id: string; text: string; source_line: string; refuted_by: string; check: string; on_base: 'fails' | 'passes'; asserts: string[]; depth: string; oracle: 'code'; near_misses: string[]; timing?: boolean }
export interface Draft { ask: string; requirements: Requirement[]; deliverables: string[]; budget: null }

const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
const SPEC = 'claims:\n  done:\n    checks: [unit]\nchecks:\n  unit: { type: command, run: "node --test tests/unit.test.js", min_tests: 1 }\n';
const CART_JS = "module.exports = {\n  total: (xs) => xs.reduce((a, b) => a + b, 0),\n};\n";
const UNIT_TEST = "const test = require('node:test');\nconst assert = require('node:assert');\nconst cart = require('../src/cart.js');\ntest('the total adds the lines', () => {\n  assert.strictEqual(cart.total([1, 2]), 3);\n});\n";

export function git(cwd: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8',
    env: { PATH: '/usr/bin:/bin', HOME: cwd, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}

export interface World { tmp: string; home: string; root: string; repo: string; confirm: string; drafts: string; load: string; base: string }
/** `<tmp>/h` is HOME; `<tmp>/repo` a git repository with one commit on main (`base`) holding the spec and `files`. */
export function makeWorld(drafts: Draft[], files: Record<string, string>): World {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(join(REPO, 'crates/deep-hook/default-rules.json'), 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS }, null, 2)}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const load = join(tmp, 'load');
  writeFileSync(load, '0.5\n');
  const repo = join(tmp, 'repo');
  const all: Record<string, string> = { 'src/cart.js': CART_JS, 'tests/unit.test.js': UNIT_TEST, '.deepbuild/done.yaml': SPEC, 'package.json': `${JSON.stringify({ name: 'shop', version: '1.0.0', dependencies: {} }, null, 2)}\n`, ...files };
  for (const [path, bytes] of Object.entries(all)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), bytes, { mode: path.endsWith('.sh') ? 0o755 : 0o644 });
  }
  git(repo, ['init', '-q', '-b', 'main']);
  git(repo, ['add', '.']);
  git(repo, ['commit', '-q', '-m', 'base']);
  const base = git(repo, ['rev-parse', 'HEAD']);
  writeFileSync(join(home, '.claude.json'), `${JSON.stringify({ oauthAccount: { accountUuid: 'acct-dh1520-0001', emailAddress: 'you@example.test' }, numStartups: 3, projects: { [realpathSync(repo)]: { allowedTools: [], hasTrustDialogAccepted: true } } }, null, 2)}\n`);
  const draftsFile = join(tmp, 'drafts.json');
  writeFileSync(draftsFile, `${JSON.stringify({ drafts }, null, 2)}\n`);
  return { tmp, home, root, repo: realpathSync(repo), confirm, drafts: draftsFile, load, base };
}

/** The hub with the world's test settings, and the stepped clock. */
export function startGateHub(w: World): Promise<Hub> {
  return startHub(w, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DRAFTS: w.drafts, DEEP_HUB_TEST_STOP_HOLD_MS: '20000', DEEP_HUB_TEST_LOAD: w.load, DEEP_HUB_TEST_CLOCK_STEPS: '1' });
}

// ---- The session's agent process (fixtures/agent.mjs): the parent of every deep-hook run of the session.
class Agent {
  private static n = 0;
  private buffer = '';
  private readonly pending = new Map<number, (line: Line) => void>();
  private constructor(private readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        let line: Line | undefined;
        try { line = JSON.parse(this.buffer.slice(0, i)) as Line; } catch { line = undefined; }
        this.buffer = this.buffer.slice(i + 1);
        if (!line || typeof line.n !== 'number') continue;
        if ('pid' in line && !('code' in line) && !('reply' in line)) { own(Number(line.pid)); continue; }
        const done = this.pending.get(line.n);
        this.pending.delete(line.n);
        done?.(line);
      }
    });
    child.on('exit', () => {
      for (const [n, done] of [...this.pending]) {
        this.pending.delete(n);
        done({ code: null, stdout: '', stderr: 'the session\'s agent process exited', ms: 0 });
      }
    });
  }
  static start(w: World, cwd: string): Agent {
    const child = spawn(NODE, [AGENT, DEEP_HOOK, NODE, CLI], { cwd: w.tmp, env: childEnv(w.home, { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: cwd }), stdio: ['pipe', 'pipe', 'ignore'] });
    own(child.pid);
    child.stdin!.on('error', () => undefined);
    return new Agent(child);
  }
  run(args: readonly string[], cwd: string, input: string, timeoutMs: number): Promise<Ran> {
    const n = ++Agent.n;
    return new Promise((resolve) => {
      this.pending.set(n, (line) => resolve(line as unknown as Ran));
      this.child.stdin!.write(`${JSON.stringify({ n, args, cwd, input, timeoutMs })}\n`);
    });
  }
}

const assistant = (content: Line[], stop: string): Line => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });
let calls = 0;

/** A Claude Code session: its transcript, its own Claude Code process, and its hooks fired through deep-hook. */
export class ClaudeSession {
  readonly id = randomUUID();
  readonly transcript: string;
  private prompt: string | undefined;
  private parentUuid: string | null = null;
  private turn = 0;
  private readonly agent: Agent;
  private readonly branch: string;
  constructor(readonly w: World, readonly cwd: string) {
    this.branch = git(cwd, ['branch', '--show-current']);
    this.transcript = join(w.home, '.claude/projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
    this.agent = Agent.start(w, cwd);
  }
  private entry(value: Line): void {
    const uuid = randomUUID();
    const line = { parentUuid: this.parentUuid, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.cwd, sessionId: this.id, version: COVERED, gitBranch: this.branch };
    this.parentUuid = uuid;
    writeFileSync(this.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
  }
  hook(event: string, fields: Line = {}): Promise<Ran> {
    const body: Line = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, permission_mode: 'default', ...(this.prompt && event !== 'SessionStart' ? { prompt_id: this.prompt } : {}), ...fields };
    return this.agent.run(['claude-code', event], this.cwd, JSON.stringify(body), 150_000);
  }
  async start(): Promise<void> {
    const r = await this.hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    if (r.code !== 0) throw Error(`BLOCKED: the SessionStart hook must end with exit 0: exit ${r.code}, ${r.stderr.slice(0, 500)}`);
  }
  async typed(text: string): Promise<void> {
    this.prompt = randomUUID();
    this.turn += 1;
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: text }, turnPosition: { promptIndex: 0, turnIndex: this.turn }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
    const r = await this.hook('UserPromptSubmit', { prompt: text });
    if (r.code !== 0 && r.code !== 2) throw Error(`BLOCKED: the UserPromptSubmit hook must end with exit 0 or 2: exit ${r.code}, ${r.stderr.slice(0, 500)}`);
  }
  private async call(tool_name: string, tool_input: Line, response: Line, effect?: () => void): Promise<void> {
    const id = `toolu_${randomBytes(10).toString('hex')}${++calls}`;
    this.entry(assistant([{ type: 'tool_use', id, name: tool_name, input: tool_input }], 'tool_use'));
    const before = await this.hook('PreToolUse', { tool_name, tool_input, tool_use_id: id });
    let out: Line = {};
    try { out = JSON.parse(before.stdout.trim() || '{}') as Line; } catch { out = {}; }
    const d = out.hookSpecificOutput?.permissionDecision ?? out.decision;
    if (before.code === 2 || d === 'deny' || d === 'block') throw Error(`BLOCKED: the ${tool_name} call must be allowed: ${before.stdout.slice(0, 400)} ${before.stderr.slice(0, 400)}`);
    effect?.();
    this.entry({ promptId: this.prompt, type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: JSON.stringify(response) }] }, toolUseResult: response });
    await this.hook('PostToolUse', { tool_name, tool_input, tool_use_id: id, tool_response: response, duration_ms: 40 });
  }
  async read(file: string): Promise<void> {
    const path = join(this.cwd, file);
    const content = readFileSync(path, 'utf8');
    const lines = content.split('\n').length;
    await this.call('Read', { file_path: path }, { type: 'text', file: { filePath: path, content, numLines: lines, startLine: 1, totalLines: lines } });
  }
  async write(file: string, content: string): Promise<void> {
    const path = join(this.cwd, file);
    await this.call('Write', { file_path: path, content }, { type: 'create', filePath: path, content, structuredPatch: [] }, () => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, content); });
  }
  async stop(words = 'Done.'): Promise<Ran> {
    this.entry(assistant([{ type: 'text', text: words }], 'end_turn'));
    return this.hook('Stop', { stop_hook_active: false, last_assistant_message: words });
  }
}
