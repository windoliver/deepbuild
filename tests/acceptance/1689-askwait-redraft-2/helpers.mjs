import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const AC2 = '#1689.a9974a50';
export const FAKE = 'corvanthe';
export const TOOL_TIMEOUT_S = 20;
const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const AGENT = join(FIXTURES, 'agent.mjs');
const DROPPED = /^(?:DEEP_|NODE_TEST|NODE_OPTIONS|CLAUDE|XDG_|GIT_|GH_|GITHUB_|ANTHROPIC_|OPENAI_|CODEX_|CURSOR_|PI_|MCP_)/;
const versionsOf = (file) => JSON.parse(readFileSync(join(CHECKOUT, 'adapters', file), 'utf8')).versions;
export const CODEX_COVERED = versionsOf('codex.facts.json').at(-1);
export const CLAUDE_COVERED = versionsOf('claude-code.facts.json').at(-1);

function deepHook() {
  const built = ['target/debug/deep-hook', 'target/release/deep-hook'].map((p) => join(CHECKOUT, p)).filter((p) => existsSync(p));
  const newest = built.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
  if (!newest) throw Error('BLOCKED: deep-hook is not built under target/; run cargo build -p deep-hook');
  return newest;
}

function factsFolder(home) {
  const folder = join(home, 'facts');
  mkdirSync(folder);
  for (const file of ['claude-code.facts.json', 'codex.facts.json', 'pi.facts.json', 'paseo.facts.json']) copyFileSync(join(CHECKOUT, 'adapters', file), join(folder, file));
  const codex = JSON.parse(readFileSync(join(CHECKOUT, 'adapters', 'codex.facts.json'), 'utf8'));
  writeFileSync(join(folder, `${FAKE}.facts.json`), `${JSON.stringify({ ...codex, agent: FAKE }, null, 2)}\n`);
  writeFileSync(join(folder, `${FAKE}.parts.mjs`), `export { default } from ${JSON.stringify(pathToFileURL(join(FIXTURES, `${FAKE}.parts.mjs`)).href)};\n`);
  return folder;
}

function stubs(home) {
  const bin = join(home, 'bin');
  mkdirSync(bin);
  const write = (name, text) => { writeFileSync(join(bin, name), text); chmodSync(join(bin, name), 0o755); };
  for (const name of ['launchctl', 'systemctl', 'claude']) write(name, '#!/bin/sh\nexit 0\n');
  write('codex', `#!/bin/sh\nif [ "$1" = --version ]; then echo "codex-cli ${CODEX_COVERED}"; fi\nexit 0\n`);
  return bin;
}

function run(argv, env, cwd, ms) {
  return new Promise((resolve) => {
    const child = spawn(argv[0], argv.slice(1), { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { out += d; });
    const timer = setTimeout(() => child.kill('SIGKILL'), ms); // deadline: a setup that hangs is killed and read as BLOCKED
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out }); });
  });
}

export async function codexSetUpHub(t) {
  if (!existsSync(CLI)) throw Error('BLOCKED: packages/cli/dist/main.js is not built; run npm run build --workspaces');
  const hook = deepHook();
  const home = realpathSync(mkdtempSync('/tmp/d1689w-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  mkdirSync(join(home, '.codex', 'sessions'), { recursive: true });
  mkdirSync(join(home, '.claude'), { recursive: true });
  const confirm = join(home, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!DROPPED.test(key)) env[key] = value;
  Object.assign(env, { HOME: home, SHELL: '/bin/sh', LC_ALL: 'C', PATH: `${stubs(home)}:${dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`, DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_FACTS: factsFolder(home) });
  const child = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  const agents = [];
  t.after(async () => {
    for (const agent of agents) agent.stop();
    if (child.exitCode === null && child.signalCode === null) {
      process.kill(child.pid, 'SIGTERM');
      const timer = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) process.kill(child.pid, 'SIGKILL'); }, 30_000); // deadline: a hub that ignores SIGTERM for 30 s is killed so the lane ends
      await exited;
      clearTimeout(timer);
    }
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const ready = await Promise.race([
    new Promise((resolve) => child.stdout.once('data', () => resolve(true))),
    exited.then(() => false),
    new Promise((resolve) => setTimeout(() => resolve(false), 60_000).unref()), // deadline: a hub not ready in 60 s is BLOCKED, not waited on
  ]);
  const hidden = (text) => text.replaceAll(CHECKOUT, '<checkout>/').replaceAll(home, '<home>').slice(-1500);
  if (!ready) throw Error(`BLOCKED: the hub did not start: ${hidden(stderr)}`);
  child.stdout.resume();
  const setup = await run([process.execPath, CLI, 'setup'], env, home, 240_000);
  if (setup.code !== 0) throw Error(`BLOCKED: deep setup exited ${setup.code}: ${hidden(setup.out)}`);
  const config = join(home, '.codex', 'config.toml');
  const text = existsSync(config) ? readFileSync(config, 'utf8') : '';
  if (!text.includes('[mcp_servers.deep]\n')) throw Error(`BLOCKED: deep setup registered no [mcp_servers.deep] in Codex's config.toml: ${hidden(text)}`);
  writeFileSync(config, text.replace('[mcp_servers.deep]\n', `[mcp_servers.deep]\ntool_timeout_sec = ${TOOL_TIMEOUT_S}\n`));
  return { home, hook, env, agents };
}

export class AgentStandIn {
  constructor(hub, child) {
    this.hub = hub;
    this.child = child;
    this.n = 0;
    this.pending = new Map();
    this.mcpIds = 0;
    createInterface({ input: child.stdout }).on('line', (raw) => {
      let line;
      try { line = JSON.parse(raw); } catch { return; }
      const done = this.pending.get(line.n);
      this.pending.delete(line.n);
      done?.(line);
    });
  }
  static start(hub, cwd) {
    const child = spawn(process.execPath, [AGENT], { cwd, env: hub.env, stdio: ['pipe', 'pipe', 'ignore'] });
    child.stdin.on('error', () => undefined);
    const agent = new AgentStandIn(hub, child);
    hub.agents.push(agent);
    return agent;
  }
  send(command) {
    const n = ++this.n;
    return new Promise((resolve, reject) => {
      this.pending.set(n, (line) => (line.failed ? reject(Error(`BLOCKED: the agent stand-in failed: ${line.failed}`)) : resolve(line)));
      this.child.stdin.write(`${JSON.stringify({ n, ...command })}\n`);
    });
  }
  async hook(agent, payload, cwd) {
    const ran = await this.send({ op: 'hook', binary: this.hub.hook, args: [agent, payload.hook_event_name], payload, cwd, timeoutMs: 90_000 });
    if (ran.code !== 0) throw Error(`BLOCKED: deep-hook ${agent} ${payload.hook_event_name} exited ${ran.code}: ${String(ran.stdout).slice(0, 400)} ${String(ran.stderr).slice(0, 400)}`);
    return ran;
  }
  async mcp(method, params, timeoutMs = 120_000) {
    const line = { jsonrpc: '2.0', method, params, ...(method.startsWith('notifications/') ? {} : { id: ++this.mcpIds }) };
    const got = await this.send({ op: 'mcp', argv: [this.hub.hook, 'mcp'], line, timeoutMs });
    return { reply: got.reply ?? null, ms: Number(got.ms) };
  }
  stop() {
    if (this.child.exitCode === null && this.child.signalCode === null) this.child.stdin.write(`${JSON.stringify({ op: 'exit' })}\n`);
  }
}

const tag = () => randomBytes(4).toString('hex');

export function codexShapedSession(hub, agent) {
  const id = randomUUID();
  const cwd = join(hub.home, `w${tag()}`);
  mkdirSync(cwd, { recursive: true });
  const transcript = join(hub.home, '.codex', 'sessions', '2026', '12', '08', `rollout-2026-12-08T09-00-00-${id}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, `${JSON.stringify({ type: 'session_meta', payload: { id, cwd, cli_version: CODEX_COVERED, originator: 'codex_cli_rs' } })}\n`);
  const turn = randomUUID();
  const payload = (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, model: 'gpt-test', permission_mode: 'default', ...(event === 'SessionStart' ? { source: 'startup' } : { turn_id: turn }), ...extra });
  return { agent, id, cwd, server: 'deep', client: { name: 'codex-mcp-client', version: CODEX_COVERED }, payload };
}

export function claudeCodeSession(hub) {
  const id = randomUUID();
  const cwd = join(hub.home, `w${tag()}`);
  mkdirSync(cwd, { recursive: true });
  const transcript = join(hub.home, '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  const prompt = randomUUID();
  const payload = (event, extra = {}) => ({ session_id: id, transcript_path: transcript, cwd, hook_event_name: event, permission_mode: 'default', ...(event === 'SessionStart' ? { source: 'startup', model: 'claude-haiku-5-5' } : { prompt_id: prompt }), ...extra });
  const wrote = (entry) => writeFileSync(transcript, `${JSON.stringify({ parentUuid: null, isSidechain: false, uuid: randomUUID(), timestamp: new Date().toISOString(), sessionId: id, cwd, version: CLAUDE_COVERED, userType: 'external', entrypoint: 'cli', ...entry })}\n`, { flag: 'a' });
  return { agent: 'claude-code', id, cwd, server: 'deepbuild', client: { name: 'claude-code', version: CLAUDE_COVERED }, payload, wrote, claude: true };
}

export async function stampedAsk(hub, session) {
  const agent = AgentStandIn.start(hub, session.cwd);
  await agent.hook(session.agent, session.payload('SessionStart'), session.cwd);
  await agent.mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: session.client });
  await agent.mcp('notifications/initialized', {});
  const text = 'Pick a header colour.';
  if (session.claude) session.wrote({ type: 'user', promptId: randomUUID(), message: { role: 'user', content: text }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
  await agent.hook(session.agent, session.payload('UserPromptSubmit', { prompt: text }), session.cwd);
  const args = { kind: 'choice', question: `Which header colour for ${session.id.slice(0, 8)}?`, options: [{ id: 'blue', label: 'Blue header' }, { id: 'green', label: 'Green header' }] };
  const call = `call_${tag()}`;
  const tool = `mcp__${session.server}__deep_ask`;
  if (session.claude) session.wrote({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${tag()}`, type: 'message', role: 'assistant', content: [{ type: 'tool_use', id: call, name: tool, input: args }], stop_reason: 'tool_use', usage: { input_tokens: 2, output_tokens: 10 } } });
  await agent.hook(session.agent, session.payload('PreToolUse', { tool_name: tool, tool_input: args, tool_use_id: call }), session.cwd);
  return { who: session.agent, agent, args };
}

export async function unansweredAsk(hub, { who, agent, args }) {
  const { reply, ms } = await agent.mcp('tools/call', { name: 'deep_ask', arguments: args });
  const raw = JSON.stringify(reply).replaceAll(hub.home, '<home>').slice(0, 600);
  const result = resultOf(reply);
  if (result?.code === 'unbound') throw Error(`BLOCKED: ${who}'s deep_ask bound to no session: its PreToolUse reached the hub late and stamped nothing: ${raw}`);
  return { result, ms, raw };
}

function resultOf(reply) {
  const result = reply?.result;
  if (result?.structuredContent) return result.structuredContent;
  const text = result?.content?.find?.((c) => c.type === 'text')?.text;
  try { return JSON.parse(text); } catch { return undefined; }
}
