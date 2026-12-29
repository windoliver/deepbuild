import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const [, , FACTS] = process.argv;
const facts = JSON.parse(readFileSync(FACTS, 'utf8'));
const VERSION = facts.versions[facts.versions.length - 1];
const TIMEOUTS = facts.hookTimeouts;
const HOME = process.env.HOME ?? '';
const SETTINGS = join(process.env.CLAUDE_CONFIG_DIR || join(HOME, '.claude'), 'settings.json');
const TOOL_EVENTS = new Set(['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest']);
const groups = new Set();
let mcp;

const say = (line) => process.stdout.write(`${JSON.stringify(line)}\n`);
const readJson = (file) => {
  try {
    const value = JSON.parse(readFileSync(file, 'utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
  } catch {
    return undefined;
  }
};
const parsed = (text) => {
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' ? value : undefined;
  } catch {
    return undefined;
  }
};
const envOf = (settings) => {
  const extra = settings && settings.env && typeof settings.env === 'object' ? settings.env : {};
  return { ...process.env, ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, String(v)])) };
};
const killGroup = (pid) => {
  try { process.kill(-pid, 'SIGKILL'); } catch { return; }
};

function transcript(payload, entry) {
  if (!payload.transcript_path) return;
  const line = { parentUuid: null, isSidechain: false, uuid: randomUUID(), timestamp: new Date().toISOString(), sessionId: payload.session_id, cwd: payload.cwd, version: VERSION, userType: 'external', entrypoint: 'cli', ...entry };
  appendFileSync(payload.transcript_path, `${JSON.stringify(line)}\n`);
}

function applies(group, event, payload) {
  const matcher = group?.matcher;
  if (matcher === undefined || matcher === null || matcher === '' || matcher === '*') return true;
  if (!TOOL_EVENTS.has(event)) return event === 'SessionStart' ? new RegExp(`^(?:${matcher})$`).test(String(payload.source ?? '')) : true;
  try { return new RegExp(`^(?:${matcher})$`).test(String(payload.tool_name ?? '')); } catch { return matcher === payload.tool_name; }
}

function runEntry(entry, event, payload, env) {
  const timeout = typeof entry.timeout === 'number' ? entry.timeout : (TIMEOUTS.perHook?.[event] ?? TIMEOUTS.defaultMs) / 1000;
  const background = Boolean(entry.async || entry.asyncRewake);
  const child = spawn('/bin/sh', ['-c', entry.command], { cwd: payload.cwd, env, stdio: ['pipe', 'pipe', 'pipe'], detached: true });
  groups.add(child.pid);
  const run = { command: entry.command, background, timeout, code: null, signal: null, stdout: '', stderr: '', timedOut: false };
  child.stdout.setEncoding('utf8').on('data', (d) => { run.stdout += d; });
  child.stderr.setEncoding('utf8').on('data', (d) => { run.stderr += d; });
  for (const stream of [child.stdin, child.stdout, child.stderr]) stream.on('error', () => undefined);
  child.stdin.end(JSON.stringify(payload));
  // deadline: Claude Code stops a hook at its entry's timeout and goes on without its reply, as this stand-in does here
  const timer = setTimeout(() => { run.timedOut = true; killGroup(child.pid); }, timeout * 1000);
  const done = new Promise((resolve) => child.on('close', (code, signal) => {
    clearTimeout(timer);
    groups.delete(child.pid);
    Object.assign(run, { code, signal });
    resolve(run);
  }));
  return { run, done };
}

async function hook({ n, event, payload }) {
  const settings = readJson(SETTINGS) ?? {};
  const env = envOf(settings);
  const full = { ...payload, hook_event_name: event };
  if (event === 'UserPromptSubmit') transcript(full, { type: 'user', message: { role: 'user', content: String(full.prompt ?? '') } });
  if (event === 'Stop') transcript(full, { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: String(full.last_assistant_message ?? '') }] } });
  const listed = Array.isArray(settings.hooks?.[event]) ? settings.hooks[event] : [];
  const seen = new Set();
  const entries = [];
  for (const group of listed) {
    if (!applies(group, event, full)) continue;
    for (const entry of Array.isArray(group?.hooks) ? group.hooks : []) {
      if (entry?.type !== 'command' || typeof entry.command !== 'string' || seen.has(entry.command)) continue;
      seen.add(entry.command);
      entries.push(entry);
    }
  }
  const runs = entries.map((entry) => runEntry(entry, event, full, env));
  say({ n, started: runs.map((r) => ({ command: r.run.command, background: r.run.background, timeout: r.run.timeout })) });
  const waited = await Promise.all(runs.filter((r) => !r.run.background).map((r) => r.done));
  say({ n, ran: waited.map((run) => ({ ...run, reply: parsed(run.stdout) ?? null })) });
}

function server() {
  if (mcp) return mcp;
  const settings = readJson(SETTINGS) ?? {};
  const entry = readJson(join(HOME, '.claude.json'))?.mcpServers?.deepbuild;
  if (!entry || typeof entry.command !== 'string') return undefined;
  const child = spawn(entry.command, Array.isArray(entry.args) ? entry.args : [], { cwd: process.cwd(), env: { ...envOf(settings), ...(entry.env ?? {}) }, stdio: ['pipe', 'pipe', 'pipe'] });
  const waiting = new Map();
  child.stdin.on('error', () => undefined);
  child.stderr.resume();
  createInterface({ input: child.stdout }).on('line', (line) => {
    const message = parsed(line);
    if (message && message.id !== undefined && waiting.has(message.id)) {
      waiting.get(message.id)(message);
      waiting.delete(message.id);
    }
  });
  child.on('exit', () => {
    for (const [id, resolve] of waiting) resolve({ id, error: { message: 'the deepbuild MCP server exited' } });
    waiting.clear();
  });
  mcp = { child, waiting };
  return mcp;
}

function call({ n, message }) {
  const s = server();
  if (!s) return say({ n, error: 'no deepbuild MCP server is registered in ~/.claude.json' });
  if (message.id === undefined) {
    s.child.stdin.write(`${JSON.stringify(message)}\n`);
    return say({ n, sent: true });
  }
  s.waiting.set(message.id, (reply) => say({ n, reply }));
  s.child.stdin.write(`${JSON.stringify(message)}\n`);
  return undefined;
}

function quit() {
  for (const pid of groups) killGroup(pid);
  if (mcp) mcp.child.kill('SIGKILL');
  process.exit(0);
}
process.on('SIGTERM', quit);

createInterface({ input: process.stdin }).on('line', (line) => {
  const command = parsed(line);
  if (!command) return;
  if (command.op === 'hook') void hook(command).catch((error) => say({ n: command.n, error: String(error) }));
  else if (command.op === 'mcp') call(command);
  else if (command.op === 'exit') quit();
}).on('close', quit);
