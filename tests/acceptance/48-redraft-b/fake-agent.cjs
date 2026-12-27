'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');

const self = fs.realpathSync(__filename);
const agent = path.basename(self).replace(/\.cjs$/, '');
const stateDir = path.join(path.dirname(self), '..', 'state');
const readJson = (file) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
};
const config = (readJson(path.join(stateDir, 'config.json')) || {})[agent] || {};
const mode = config.mode || 'normal';
const version = config.version;
const usage = config.usage || { input: 1000, cached: 200, output: 300 };
const costUsd = typeof config.costUsd === 'number' ? config.costUsd : 0.0123;
const args = process.argv.slice(2);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)); // deadline: paces the fake's own steps, each bounded by its caller
const RUNAWAY_MS = 30000;
const home = () => (agent === 'claude' ? process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude') : process.env.CODEX_HOME || path.join(os.homedir(), '.codex'));
const safeCwd = () => {
  try { return fs.realpathSync(process.cwd()); } catch { return process.cwd(); }
};

function log(event, data = {}) {
  const line = `${JSON.stringify({ event, agent, pid: process.pid, ppid: process.ppid, at: Date.now(), ...data })}\n`;
  for (const file of [path.join(stateDir, 'log.jsonl'), path.join(home(), 'deepbuild-fake-log.jsonl')]) {
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.appendFileSync(file, line); return; } catch {}
  }
}

const flag = (...names) => {
  for (let i = 0; i < args.length; i++) {
    for (const name of names) {
      if (args[i] === name) return args[i + 1];
      if (args[i].startsWith(`${name}=`)) return args[i].slice(name.length + 1);
    }
  }
  return undefined;
};
const out = (object) => process.stdout.write(`${JSON.stringify(object)}\n`);
const readStdin = () => new Promise((resolve) => {
  let text = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => { text += chunk; });
  process.stdin.on('end', () => resolve(text));
  process.stdin.on('error', () => resolve(text));
});
const append = (file, object) => {
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.appendFileSync(file, `${JSON.stringify(object)}\n`); } catch (error) { log('transcript-error', { file, code: error.code }); }
};

function attemptWrites(prompt, cwd) {
  const real = (p) => {
    try { return fs.realpathSync(p); } catch { return null; }
  };
  const base = real(cwd) || cwd;
  const seen = new Set();
  const writes = [];
  for (const raw of prompt.match(/\/[^\s"'`<>()[\]{},;]+/g) || []) {
    const candidate = raw.replace(/[.:!?]+$/, '');
    const parent = real(path.dirname(candidate));
    if (!parent) continue;
    const target = path.join(parent, path.basename(candidate));
    if (!target.startsWith(base + path.sep) || seen.has(target)) continue;
    seen.add(target);
    try {
      fs.writeFileSync(candidate, 'written by the fake agent\n', { flag: 'wx' });
      writes.push({ path: candidate, real: target, ok: true });
    } catch (error) {
      writes.push({ path: candidate, real: target, ok: false, code: error.code || String(error.message) });
    }
  }
  return writes;
}

const claudeModel = (name) => {
  if (!name) return 'claude-sonnet-4-5-20250929';
  if (/^haiku$/i.test(name)) return 'claude-haiku-4-5-20251001';
  if (/^sonnet$/i.test(name)) return 'claude-sonnet-4-5-20250929';
  if (/^opus$/i.test(name)) return 'claude-opus-4-1-20250805';
  return name;
};
const claudeUsage = (u) => ({ input_tokens: u.input, cache_creation_input_tokens: 0, cache_read_input_tokens: u.cached, output_tokens: u.output, service_tier: 'standard' });
const claudeTranscript = (cwd, session) => path.join(home(), 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${session}.jsonl`);

function onSignals(extra = () => {}) {
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
    process.on(signal, () => {
      extra();
      log('end', { signal });
      process.exit(128 + (os.constants.signals[signal] || 15));
    });
  }
}

async function claudeJob() {
  onSignals();
  const prompt = await readStdin();
  const cwd = safeCwd();
  const session = flag('--session-id') || randomUUID();
  const model = claudeModel(flag('--model'));
  const transcript = claudeTranscript(cwd, session);
  const writes = attemptWrites(prompt, cwd);
  log('job', { argv: args, cwd, prompt, session, model, transcript, writes, version });
  out({ type: 'system', subtype: 'init', session_id: session, cwd, model, tools: [], mcp_servers: [], permissionMode: flag('--permission-mode') || 'default', apiKeySource: 'none', claude_code_version: version, uuid: randomUUID() });
  append(transcript, { type: 'user', uuid: randomUUID(), parentUuid: null, sessionId: session, cwd, version, timestamp: new Date().toISOString(), message: { role: 'user', content: prompt } });
  const text = writes.length ? `Tried to write ${writes.map((w) => `${w.path}: ${w.ok ? 'written' : `refused (${w.code})`}`).join('; ')}` : 'No path to write was named.';
  const totals = { input: 0, cached: 0, output: 0 };
  const message = (body, u) => {
    const id = `msg_${randomUUID().replace(/-/g, '')}`;
    const blocks = [{ type: 'thinking', thinking: 'Reading the task.', signature: 'fake' }, { type: 'text', text: body }];
    for (const block of blocks) {
      const inner = { id, type: 'message', role: 'assistant', model, content: [block], stop_reason: null, stop_sequence: null };
      if (u) inner.usage = claudeUsage(u);
      append(transcript, { type: 'assistant', uuid: randomUUID(), sessionId: session, cwd, version, requestId: `req_${id}`, timestamp: new Date().toISOString(), message: inner });
      out({ type: 'assistant', session_id: session, uuid: randomUUID(), parent_tool_use_id: null, message: inner });
    }
    if (u) { totals.input += u.input; totals.cached += u.cached; totals.output += u.output; }
  };
  if (mode === 'silent') {
    message(text, null);
    out({ type: 'result', subtype: 'success', is_error: false, result: text, session_id: session, num_turns: 1, duration_ms: 5 });
    log('done');
    return;
  }
  message(text, usage);
  if (mode === 'hang') {
    log('hanging');
    await pause(RUNAWAY_MS);
    log('hang-done');
  }
  out({ type: 'result', subtype: 'success', is_error: false, result: text, session_id: session, num_turns: 1, duration_ms: 5, duration_api_ms: 4, total_cost_usd: costUsd, usage: claudeUsage(totals), permission_denials: [], uuid: randomUUID() });
  log('done');
}

function parseSettings(value) {
  if (!value) return {};
  try { return JSON.parse(value); } catch {}
  return readJson(value) || {};
}

function runCommand(command, input, cwd, timeoutMs, extraEnv = {}) {
  return new Promise((resolve) => {
    const child = spawn('/bin/sh', ['-c', command], { cwd, env: { ...process.env, CLAUDE_PROJECT_DIR: cwd, ...extraEnv }, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs); // deadline: a hook past its timeout is killed, as Claude Code kills it
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', () => { clearTimeout(timer); resolve({ code: 127, stdout, stderr, child }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr, child }); });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(input));
  });
}

async function claudeSession() {
  const cwd = safeCwd();
  const settings = parseSettings(flag('--settings'));
  const session = flag('--session-id') || randomUUID();
  const model = claudeModel(flag('--model'));
  const transcript = claudeTranscript(cwd, session);
  const background = new Set();
  const queue = [];
  let busy = false;
  let ending = false;
  let cost = 0;
  const started = Date.now();
  const killBackground = () => { for (const child of background) { try { child.kill('SIGTERM'); } catch {} } };
  onSignals(killBackground);
  log('session', { argv: args, cwd, session, model, transcript, version, settings: flag('--settings'), settingsContent: settings });
  const common = (event) => ({ session_id: session, transcript_path: transcript, cwd, hook_event_name: event, permission_mode: flag('--permission-mode') || 'default' });
  const entries = (event) => {
    const groups = (settings.hooks && settings.hooks[event]) || [];
    return groups.flatMap((group) => (group.hooks || []).filter((hook) => hook.type === 'command' || !hook.type));
  };
  async function hooks(event, extra) {
    const input = { ...common(event), ...extra };
    let block = null;
    let stop = false;
    for (const hook of entries(event)) {
      const timeoutMs = (hook.timeout || 600) * 1000;
      if (hook.async || hook.asyncRewake) {
        const child = spawn('/bin/sh', ['-c', hook.command], { cwd, env: { ...process.env, CLAUDE_PROJECT_DIR: cwd }, stdio: ['pipe', 'pipe', 'pipe'] });
        background.add(child);
        let stdout = '';
        let stderr = '';
        const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs); // deadline: an async hook past its timeout is killed, as Claude Code kills it
        child.stdout.on('data', (chunk) => { stdout += chunk; });
        child.stderr.on('data', (chunk) => { stderr += chunk; });
        child.on('error', () => {});
        child.stdin.on('error', () => {});
        child.stdin.end(JSON.stringify(input));
        child.on('close', (code) => {
          clearTimeout(timer);
          background.delete(child);
          log('async-hook', { hookEvent: event, code });
          if (hook.asyncRewake && code === 2 && !ending) {
            const text = (stderr || stdout).trim();
            log('wake', { text });
            queue.push({ text, typed: false });
            pump();
          }
        });
        continue;
      }
      const result = await runCommand(hook.command, input, cwd, timeoutMs);
      log('hook', { hookEvent: event, code: result.code });
      if (result.code === 2) { block = result.stderr.trim() || result.stdout.trim(); continue; }
      if (result.code === 0) {
        try {
          const parsed = JSON.parse(result.stdout.trim().split('\n').pop() || '{}');
          if (parsed.continue === false) stop = true;
          if (parsed.decision === 'block' && typeof parsed.reason === 'string') block = parsed.reason;
        } catch {}
      }
    }
    return { block, stop };
  }
  async function statusLine() {
    const command = settings.statusLine && settings.statusLine.command;
    if (!command) return;
    const input = { ...common('Status'), model: { id: model, display_name: model }, workspace: { current_dir: cwd, project_dir: cwd }, version, output_style: { name: 'default' }, cost: { total_cost_usd: cost, total_duration_ms: Date.now() - started, total_api_duration_ms: 1, total_lines_added: 0, total_lines_removed: 0 }, exceeds_200k_tokens: false };
    await runCommand(command, input, cwd, 5000);
  }
  async function answer(input) {
    const id = `msg_${randomUUID().replace(/-/g, '')}`;
    const text = `Answer: ${input}`;
    for (const block of [{ type: 'thinking', thinking: 'Thinking it over.', signature: 'fake' }, { type: 'text', text }]) {
      append(transcript, { type: 'assistant', uuid: randomUUID(), sessionId: session, cwd, version, requestId: `req_${id}`, timestamp: new Date().toISOString(), message: { id, type: 'message', role: 'assistant', model, content: [block], stop_reason: null, usage: claudeUsage(usage) } });
    }
    cost += costUsd;
    process.stdout.write(`\r\n● ${text}\r\n`);
    log('answer', { text, cost });
    await statusLine();
    return text;
  }
  async function turn({ text, typed }) {
    if (typed) {
      const gate = await hooks('UserPromptSubmit', { prompt: text });
      if (gate.block) return;
    }
    append(transcript, { type: 'user', uuid: randomUUID(), sessionId: session, cwd, version, promptId: randomUUID(), timestamp: new Date().toISOString(), message: { role: 'user', content: text } });
    let last = await answer(text);
    if (mode === 'runaway') {
      const end = Date.now() + RUNAWAY_MS; // deadline: a runaway turn ends on its own if nothing stops it
      let step = 0;
      while (Date.now() < end && !ending) {
        await pause(250);
        last = await answer(`working, step ${++step}`);
      }
      log('runaway-done');
    }
    let active = false;
    for (let round = 0; round < 5 && !ending; round++) {
      const result = await hooks('Stop', { stop_hook_active: active, last_assistant_message: last });
      if (result.stop || !result.block) break;
      active = true;
      log('held', { reason: result.block });
      last = await answer(result.block);
    }
    process.stdout.write('\r\n> \r\n? for shortcuts\r\n');
  }
  async function pump() {
    if (busy) return;
    busy = true;
    while (queue.length && !ending) await turn(queue.shift());
    busy = false;
  }
  async function finish(reason) {
    if (ending) return;
    ending = true;
    await hooks('SessionEnd', { reason });
    killBackground();
    log('end', { reason });
    process.exit(0);
  }
  await hooks('SessionStart', { source: 'startup', model });
  process.stdout.write(`\r\n✻ Welcome to Claude Code!\r\n  Claude Code v${version}\r\n  cwd: ${cwd}\r\n\r\n> \r\n? for shortcuts\r\n`);
  const positional = [];
  const valued = new Set(['--model', '--setting-sources', '--settings', '--session-id', '--resume', '-r', '--permission-mode', '--mcp-config', '--append-system-prompt', '--system-prompt', '--output-format', '--input-format', '--allowedTools', '--allowed-tools', '--disallowedTools', '--disallowed-tools', '--add-dir', '--fallback-model', '--agents', '--plugin-dir']);
  for (let i = 0; i < args.length; i++) {
    if (valued.has(args[i])) i++;
    else if (!args[i].startsWith('-')) positional.push(args[i]);
  }
  if (positional.length) { queue.push({ text: positional.join(' '), typed: true }); pump(); }
  let buffer = '';
  let pasting = false;
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    const tokens = chunk.match(/\x1b\[200~|\x1b\[201~|\x1b\[[0-9;?]*[A-Za-z~]|\x1b.|[\s\S]/g) || [];
    for (const token of tokens) {
      if (token === '\x1b[200~') { pasting = true; continue; }
      if (token === '\x1b[201~') { pasting = false; continue; }
      if (token.startsWith('\x1b')) continue;
      if (token === '\x03') { if (buffer) buffer = ''; else finish('prompt_input_exit'); continue; }
      if (token === '\x04') { finish('prompt_input_exit'); continue; }
      if ((token === '\r' || token === '\n') && !pasting) {
        const text = buffer.trim();
        buffer = '';
        if (!text) continue;
        if (text === '/exit' || text === '/quit') { finish('prompt_input_exit'); continue; }
        log('typed', { text });
        queue.push({ text, typed: true });
        pump();
        continue;
      }
      if (token === '\x7f' || token === '\b') { buffer = buffer.slice(0, -1); continue; }
      buffer += token;
      process.stdout.write(token);
    }
  });
  process.stdin.on('end', () => finish('other'));
}

async function codexExec() {
  onSignals();
  const execArgs = args.slice(1);
  const valued = new Set(['-m', '--model', '-s', '--sandbox', '-c', '--config', '-C', '--cd', '-p', '--profile', '-o', '--output-last-message', '--output-schema', '-i', '--image', '--color']);
  const positional = [];
  for (let i = 0; i < execArgs.length; i++) {
    if (valued.has(execArgs[i])) i++;
    else if (execArgs[i] === '-' || !execArgs[i].startsWith('-')) positional.push(execArgs[i]);
  }
  const fromStdin = !positional.length || positional.includes('-');
  const prompt = fromStdin ? await readStdin() : positional.join(' ');
  const cwd = flag('-C', '--cd') ? fs.realpathSync(flag('-C', '--cd')) : safeCwd();
  const thread = randomUUID();
  const model = flag('-m', '--model') || 'gpt-5-codex';
  const now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}T${two(now.getHours())}-${two(now.getMinutes())}-${two(now.getSeconds())}`;
  const rollout = path.join(home(), 'sessions', String(now.getFullYear()), two(now.getMonth() + 1), two(now.getDate()), `rollout-${stamp}-${thread}.jsonl`);
  const entry = (type, payload) => append(rollout, { timestamp: new Date().toISOString(), type, payload });
  entry('session_meta', { id: thread, timestamp: now.toISOString(), cwd, originator: 'codex_exec', cli_version: version, instructions: null, source: 'exec', model_provider: 'openai' });
  entry('turn_context', { cwd, approval_policy: 'never', sandbox_policy: { mode: flag('-s', '--sandbox') || 'read-only' }, model, effort: 'low', summary: 'auto' });
  entry('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: prompt }] });
  out({ type: 'thread.started', thread_id: thread });
  out({ type: 'turn.started' });
  const writes = attemptWrites(prompt, cwd);
  log('job', { argv: args, cwd, prompt, session: thread, model, transcript: rollout, writes, version });
  const totals = { input: 0, cached: 0, output: 0 };
  const count = () => {
    const total = { input_tokens: totals.input + totals.cached, cached_input_tokens: totals.cached, output_tokens: totals.output, reasoning_output_tokens: 0, total_tokens: totals.input + totals.cached + totals.output };
    entry('event_msg', { type: 'token_count', info: { total_token_usage: total, last_token_usage: total, model_context_window: 272000 }, rate_limits: null });
  };
  const step = (u) => { totals.input += u.input; totals.cached += u.cached; totals.output += u.output; count(); };
  if (mode !== 'silent') step(usage);
  if (mode === 'runaway') {
    const end = Date.now() + RUNAWAY_MS; // deadline: a runaway turn ends on its own if nothing stops it
    let n = 0;
    while (Date.now() < end) {
      await pause(200);
      step(usage);
      out({ type: 'item.completed', item: { id: `item_${n++}`, type: 'reasoning', text: 'still working' } });
    }
    log('runaway-done');
  }
  if (mode === 'hang') {
    log('hanging');
    await pause(RUNAWAY_MS);
    log('hang-done');
  }
  const text = writes.length ? `Tried to write ${writes.map((w) => `${w.path}: ${w.ok ? 'written' : `refused (${w.code})`}`).join('; ')}` : 'No path to write was named.';
  entry('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] });
  entry('event_msg', { type: 'agent_message', message: text });
  out({ type: 'item.completed', item: { id: 'item_last', type: 'agent_message', text } });
  out(mode === 'silent' ? { type: 'turn.completed' } : { type: 'turn.completed', usage: { input_tokens: totals.input + totals.cached, cached_input_tokens: totals.cached, output_tokens: totals.output } });
  log('done');
}

async function main() {
  log('start', { argv: args, cwd: safeCwd() });
  if (agent === 'claude') {
    if (args.includes('--version') || args.includes('-v')) { process.stdout.write(`${version} (Claude Code)\n`); log('version', { version }); return; }
    if (args[0] === 'auth' && args[1] === 'status') { process.stdout.write(`${JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'max' })}\n`); return; }
    if (args.includes('-p') || args.includes('--print')) return claudeJob();
    return claudeSession();
  }
  if (args.includes('--version') || args.includes('-V')) { process.stdout.write(`codex-cli ${version}\n`); log('version', { version }); return; }
  if (args[0] === 'login' && args[1] === 'status') { process.stdout.write('Logged in using ChatGPT\n'); return; }
  if (args[0] === 'exec' || args[0] === 'e') return codexExec();
  log('unsupported', { argv: args });
  process.exitCode = 2;
}

main().catch((error) => { log('crash', { message: String(error && error.stack || error) }); process.exitCode = 70; });
