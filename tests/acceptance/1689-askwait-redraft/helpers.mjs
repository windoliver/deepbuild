import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const ADAPTERS_ENTRY = join(REPO, 'packages/adapters/dist/unchecked.js');
const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
const NODE = process.execPath;
const STAND_IN = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));
const CRITERION = 'Each moved family keeps its tests green, and a fake adapter that declares the same caps and facts gets the same behavior through the real hub';

export const ID = `#1689.${createHash('sha256').update(CRITERION.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8)}`;
export const TOOL_TIMEOUT_S = 20;

const CODEX_HOOKS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUse', 'PreCompact', 'PostCompact', 'SubagentStart', 'SubagentStop', 'Stop', 'Interrupt', 'SessionEnd'];
const CODEX_STOP_TIMEOUT_S = 45 * 60;
const factsOf = (file) => JSON.parse(readFileSync(join(REPO, 'adapters', file), 'utf8'));

export const CODEX = { agent: 'codex', name: 'Codex', shape: 'rollout', facts: 'codex.facts.json', server: 'deep', client: 'codex-mcp-client', installed: true };
export const QUILLMERE = { agent: 'quillmere', name: "quillmere, the fake declaring Codex's facts and parts", shape: 'rollout', facts: 'codex.facts.json', server: 'deep', client: 'quillmere-mcp-client', installed: true, model: 'codex' };
export const CLAUDE_CODE = { agent: 'claude-code', name: 'Claude Code', shape: 'projects', facts: 'claude-code.facts.json', server: 'deepbuild', client: 'claude-code', installed: false };

const ASKS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};

// deadline: bounds a wait for the hub, a process or a deep_ask call; past Codex's tool_timeout_sec Codex cuts the call off
const deadline = (ms) => new Promise((resolve) => { setTimeout(resolve, ms).unref(); });
const parseObject = (raw) => {
  try {
    const value = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : undefined;
  } catch {
    return undefined;
  }
};
export const stands = (condition, why) => { if (!condition) throw Error(`BLOCKED: ${why}`); };

const made = [];
const owned = new Set();
const exits = [];
function own(pid, exit = Promise.resolve()) {
  if (!pid) return;
  owned.add(pid);
  exits.push(exit);
}
function alive(pid) {
  try {
    process.kill(pid, 0);
  } catch (error) {
    return error.code === 'EPERM';
  }
  try {
    return !/Z/.test(execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }));
  } catch {
    return false;
  }
}
export async function cleanup() {
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch { }
  await Promise.race([Promise.all(exits.splice(0)), deadline(5000)]);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

function childEnv(home, extra = {}) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|CLAUDE|CODEX|OPENAI_|ANTHROPIC_|MCP_|NODE_TEST)/.test(key) || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}

function factsFolder(dir) {
  mkdirSync(dir);
  for (const file of readdirSync(join(REPO, 'adapters')).filter((f) => f.endsWith('.facts.json'))) writeFileSync(join(dir, file), readFileSync(join(REPO, 'adapters', file)));
  writeFileSync(join(dir, `${QUILLMERE.agent}.facts.json`), `${JSON.stringify({ ...factsOf(QUILLMERE.facts), agent: QUILLMERE.agent }, null, 2)}\n`);
  writeFileSync(join(dir, `${QUILLMERE.agent}.parts.mjs`), [
    `import { shipped } from ${JSON.stringify(pathToFileURL(ADAPTERS_ENTRY).href)};`,
    `const { facts, mapHook, ...parts } = shipped().get(${JSON.stringify(QUILLMERE.model)});`,
    'export default parts;',
    '',
  ].join('\n'));
}

const shellQuote = (value) => `'${value.replaceAll("'", "'\\''")}'`;
function installCodexAsSetupDoes(home, root) {
  const codexHome = join(home, '.codex');
  const hook = join(root, 'bin', 'deep-hook');
  mkdirSync(dirname(hook), { recursive: true });
  symlinkSync(DEEP_HOOK, hook);
  const hooks = Object.fromEntries(CODEX_HOOKS.map((event) => [event, { hooks: [{ type: 'command', command: `exec ${shellQuote(hook)} codex ${event}`, ...(event === 'Stop' ? { timeout: CODEX_STOP_TIMEOUT_S } : {}) }] }]));
  const server = { command: hook, args: ['mcp'] };
  writeFileSync(join(codexHome, 'hooks.json'), `${JSON.stringify({ hooks }, null, 2)}\n`);
  writeFileSync(join(codexHome, 'config.toml'), `[mcp_servers.deep]\ncommand = ${JSON.stringify(server.command)}\nargs = ${JSON.stringify(server.args)}\ndefault_tools_approval_mode = "approve"\ntool_timeout_sec = ${TOOL_TIMEOUT_S}\n`);
  writeFileSync(join(root, 'codex-hooks.json'), `${JSON.stringify({ hooks, home: codexHome, server }, null, 2)}\n`);
  return hook;
}

export function makeWorld() {
  stands(existsSync(CLI), 'packages/cli/dist/main.js is missing: run npm run build --workspaces first');
  stands(existsSync(ADAPTERS_ENTRY), 'packages/adapters/dist/unchecked.js is missing: run npm run build --workspaces first');
  stands(existsSync(DEEP_HOOK), 'target/debug/deep-hook is missing: run cargo build --locked -p deep-hook first');
  const tmp = realpathSync(mkdtempSync('/tmp/dh1689w-'));
  made.push(tmp);
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude', 'projects'), { recursive: true });
  mkdirSync(join(home, '.codex', 'sessions'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(join(REPO, 'crates/deep-hook/default-rules.json'), 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: ASKS }, null, 2)}\n`);
  const codexHook = installCodexAsSetupDoes(home, root);
  const facts = join(tmp, 'facts');
  factsFolder(facts);
  const repo = join(tmp, 'repo');
  mkdirSync(join(repo, 'src'), { recursive: true });
  const git = (args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd: repo, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
  git(['init', '-q', '-b', 'main']);
  writeFileSync(join(repo, 'src', 'header.css'), '.header { color: black; }\n');
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
  return { tmp, home, root, repo: realpathSync(repo), facts, codexHook };
}

export async function startHub(w) {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(w.home, { DEEP_HUB_TEST_FACTS: w.facts }), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const exit = new Promise((resolve) => child.on('exit', () => resolve()));
  own(child.pid, exit);
  let out = '';
  let err = '';
  child.stderr.setEncoding('utf8').on('data', (d) => (err += d));
  const ready = await Promise.race([
    new Promise((resolve) => {
      child.stdout.setEncoding('utf8').on('data', (d) => {
        out += d;
        if (out.includes('\n')) resolve(parseObject(out.split('\n')[0]));
      });
    }),
    exit.then(() => undefined),
    deadline(120_000).then(() => undefined),
  ]);
  stands(ready?.ready === true, `the hub did not start with the fake's facts and parts in DEEP_HUB_TEST_FACTS: ${err.slice(-1500)}`);
  return { stderr: () => err };
}

class Session {
  constructor(w, a) {
    this.w = w;
    this.a = a;
    this.id = randomUUID();
    this.turn = randomUUID();
    this.promptId = randomUUID();
    this.version = factsOf(a.facts).versions.at(-1);
    this.hook = a.installed ? w.codexHook : DEEP_HOOK;
    this.n = 0;
    this.ids = 0;
    this.buffer = '';
    this.pending = new Map();
    const now = new Date();
    if (a.shape === 'rollout') {
      const day = now.toISOString().slice(0, 10).replace(/-/g, '/');
      const stamp = now.toISOString().slice(0, 19).replace(/:/g, '-');
      this.transcript = join(w.home, '.codex', 'sessions', day, `rollout-${stamp}-${this.id}.jsonl`);
      mkdirSync(dirname(this.transcript), { recursive: true });
      this.write({ timestamp: now.toISOString(), type: 'session_meta', payload: { session_id: this.id, id: this.id, timestamp: now.toISOString(), cwd: w.repo, originator: 'codex_cli_rs', cli_version: this.version, source: 'cli' } });
    } else {
      this.transcript = join(w.home, '.claude', 'projects', w.repo.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
      mkdirSync(dirname(this.transcript), { recursive: true });
    }
    const child = spawn(NODE, [STAND_IN], { cwd: w.repo, env: childEnv(w.home), stdio: ['pipe', 'pipe', 'ignore'] });
    own(child.pid, new Promise((resolve) => child.on('exit', () => resolve())));
    child.stdin.on('error', () => undefined);
    child.stdout.setEncoding('utf8').on('data', (d) => {
      this.buffer += d;
      let i;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = parseObject(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
        if (!line || typeof line.n !== 'number') continue;
        const done = this.pending.get(line.n);
        this.pending.delete(line.n);
        done?.(line);
      }
    });
    child.on('exit', () => {
      for (const [n, done] of [...this.pending]) {
        this.pending.delete(n);
        done({ failed: `the ${a.name} stand-in exited` });
      }
    });
    this.child = child;
  }
  write(entry) { appendFileSync(this.transcript, `${JSON.stringify(entry)}\n`); }
  send(command) {
    const n = ++this.n;
    return new Promise((resolve) => {
      this.pending.set(n, resolve);
      this.child.stdin.write(`${JSON.stringify({ n, ...command })}\n`);
    });
  }
  payload(event, extra) {
    const base = { session_id: this.id, transcript_path: this.transcript, cwd: this.w.repo, hook_event_name: event, permission_mode: 'default' };
    if (this.a.shape === 'rollout') Object.assign(base, { model: 'gpt-5.5' }, event === 'SessionStart' ? { source: 'startup' } : { turn_id: this.turn });
    else Object.assign(base, event === 'SessionStart' ? { source: 'startup', model: 'claude-opus-4-5' } : { prompt_id: this.promptId });
    return { ...base, ...extra };
  }
  fire(event, extra = {}) {
    return this.send({ op: 'hook', argv: [this.hook, this.a.agent, event], payload: this.payload(event, extra), cwd: this.w.repo });
  }
  prompt(text) {
    const at = new Date().toISOString();
    if (this.a.shape === 'rollout') {
      this.turn = randomUUID();
      this.write({ timestamp: at, type: 'event_msg', payload: { type: 'task_started', turn_id: this.turn } });
      this.write({ timestamp: at, type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } });
      this.write({ timestamp: at, type: 'event_msg', payload: { type: 'user_message', message: text, images: [] } });
    } else {
      this.promptId = randomUUID();
      this.write({ type: 'user', message: { role: 'user', content: text }, uuid: randomUUID(), parentUuid: null, isSidechain: false, userType: 'external', promptId: this.promptId, sessionId: this.id, cwd: this.w.repo, version: this.version, timestamp: at });
    }
    return this.fire('UserPromptSubmit', { prompt: text });
  }
  async mcp(method, params) {
    const line = params === undefined ? { jsonrpc: '2.0', method } : { jsonrpc: '2.0', id: ++this.ids, method, params };
    const r = await this.send({ op: 'mcp', argv: [this.hook, 'mcp'], line, timeoutMs: 120_000 });
    stands(!r.failed, `${this.a.name}'s deep mcp: ${r.failed}`);
    return r.reply ?? null;
  }
  async askUnanswered(question) {
    const init = await this.mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: this.a.client, version: this.version } });
    stands(init?.result, `deep mcp must take ${this.a.name}'s initialize: ${JSON.stringify(init)}`);
    await this.mcp('notifications/initialized');
    const args = { kind: 'choice', question, options: [{ id: 'blue', label: 'Blue header' }, { id: 'green', label: 'Green header' }] };
    await this.fire('PreToolUse', { tool_name: `mcp__${this.a.server}__deep_ask`, tool_input: args, tool_use_id: `call_${randomBytes(8).toString('hex')}` });
    const reply = this.mcp('tools/call', { name: 'deep_ask', arguments: args });
    const beforeToolTimeout = Promise.race([reply.then(() => true), deadline(TOOL_TIMEOUT_S * 1000).then(() => false)]);
    return { beforeToolTimeout: await beforeToolTimeout, reply: await reply };
  }
}

const resultOf = (reply) => {
  const text = reply?.result?.content?.find?.((c) => c?.type === 'text')?.text;
  return reply?.result?.structuredContent ?? (typeof text === 'string' ? parseObject(text) : undefined);
};
export const statusOf = (asked) => resultOf(asked.reply)?.status;
export const shown = (asked) => `it replied ${asked.beforeToolTimeout ? 'before' : 'only after'} the ${TOOL_TIMEOUT_S} s tool_timeout_sec: ${JSON.stringify(asked.reply).slice(0, 700)}`;

export async function sessionThatAsks(w, a) {
  const s = new Session(w, a);
  await s.fire('SessionStart');
  await s.prompt('Make the header match the brand.');
  return s.askUnanswered(`Which header colour for ${a.agent}, ${randomBytes(4).toString('hex')}?`);
}
