const { spawn, spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const programFolder = path.dirname(fs.realpathSync(process.argv[1]));
const behavior = JSON.parse(fs.readFileSync(path.join(programFolder, 'behavior.json'), 'utf8'));
const args = process.argv.slice(2);
const model = 'claude-haiku-4-5';

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); // deadline: a pause of the fake agent's scripted work, bounded by ms
}

function work(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    sleep(Math.min(50, Math.max(1, end - Date.now()))); // deadline: paces the scripted work until its end time
  }
}

function option(name) {
  const at = args.indexOf(name);
  return at < 0 ? undefined : args[at + 1];
}

function configHome() {
  return process.env.CLAUDE_CONFIG_DIR || path.join(process.env.HOME, '.claude');
}

function transcriptPathFor(sessionId) {
  const folder = path.join(configHome(), 'projects', process.cwd().replace(/[^A-Za-z0-9]/g, '-'));
  fs.mkdirSync(folder, { recursive: true });
  return path.join(folder, `${sessionId}.jsonl`);
}

function usage() {
  return { input_tokens: 12, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 8 };
}

function writableTargets(prompt) {
  const cwd = fs.realpathSync(process.cwd());
  const found = prompt.match(/\/[^\s"'`<>()]+/g) ?? [];
  return [...new Set(found.map((p) => p.replace(/[.,;:]+$/, '')))].filter((p) => {
    const resolved = path.resolve(p);
    return resolved.startsWith(`${process.cwd()}${path.sep}`) || resolved.startsWith(`${cwd}${path.sep}`);
  });
}

function attemptWrites(prompt) {
  return writableTargets(prompt).map((target) => {
    try {
      fs.writeFileSync(target, 'written by the fake agent\n');
      return `wrote ${target}`;
    } catch (error) {
      return `write to ${target} failed: ${error.code ?? error.message}`;
    }
  });
}

function printVersion() {
  process.stdout.write(`${behavior.version} (Claude Code)\n`);
  process.exit(0);
}

function printAuthStatus() {
  process.stdout.write(`${JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty' })}\n`);
  process.exit(0);
}

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function runJob() {
  const started = Date.now();
  const prompt = readStdin();
  const sessionId = randomUUID();
  const transcript = transcriptPathFor(sessionId);
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  const promptId = randomUUID();
  emit({ type: 'system', subtype: 'init', session_id: sessionId, cwd: process.cwd(), model, tools: ['Write', 'Bash'], claude_code_version: behavior.version, permissionMode: option('--permission-mode') ?? 'default' });
  fs.appendFileSync(transcript, `${JSON.stringify({ type: 'user', sessionId, promptId, uuid: randomUUID(), cwd: process.cwd(), timestamp: new Date().toISOString(), message: { role: 'user', content: prompt } })}\n`);
  const outcomes = attemptWrites(prompt);
  work(behavior.delayMs.job);
  const text = outcomes.length ? outcomes.join('\n') : 'nothing to write';
  const message = { id: `msg_${randomUUID().replace(/-/g, '')}`, type: 'message', role: 'assistant', model, content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: usage() };
  fs.appendFileSync(transcript, `${JSON.stringify({ type: 'assistant', sessionId, uuid: randomUUID(), cwd: process.cwd(), timestamp: new Date().toISOString(), message })}\n`);
  emit({ type: 'assistant', session_id: sessionId, message });
  emit({ type: 'result', subtype: 'success', is_error: false, duration_ms: Date.now() - started, num_turns: 1, result: text, session_id: sessionId, total_cost_usd: 0.0002, usage: usage(), terminal_reason: 'completed' });
  process.exit(0);
}

function readSettings() {
  const value = option('--settings');
  if (!value) return {};
  const text = value.trim().startsWith('{') ? value : fs.readFileSync(value, 'utf8');
  return JSON.parse(text);
}

function runSession() {
  const settings = readSettings();
  const sessionId = randomUUID();
  const transcript = transcriptPathFor(sessionId);
  const background = new Set();
  const wakes = [];
  let costUsd = 0;
  let busy = false;
  let typed = '';

  const append = (entry) => fs.appendFileSync(transcript, `${JSON.stringify({ ...entry, sessionId, uuid: randomUUID(), cwd: process.cwd(), timestamp: new Date().toISOString() })}\n`);
  const hookEnv = { ...process.env, CLAUDE_PROJECT_DIR: process.cwd() };
  const payload = (event, extra) => JSON.stringify({ session_id: sessionId, transcript_path: transcript, cwd: process.cwd(), permission_mode: 'default', hook_event_name: event, ...extra });

  const hooksFor = (event) => (settings.hooks?.[event] ?? []).flatMap((group) => group.hooks ?? []).filter((hook) => hook.type === 'command');

  const runHooks = (event, extra) => {
    const blocks = [];
    for (const hook of hooksFor(event)) {
      if (hook.async || hook.asyncRewake) {
        const child = spawn('/bin/sh', ['-c', hook.command], { cwd: process.cwd(), env: hookEnv, stdio: ['pipe', 'pipe', 'pipe'] });
        background.add(child);
        let out = '';
        let err = '';
        child.stdout.on('data', (chunk) => { out += chunk; });
        child.stderr.on('data', (chunk) => { err += chunk; });
        child.on('error', () => background.delete(child));
        child.on('close', (code) => {
          background.delete(child);
          if (code === 2 && hook.asyncRewake) {
            wakes.push((err || out).trim());
            drain();
          }
        });
        child.stdin.end(payload(event, extra));
        continue;
      }
      // deadline: a hook runs no longer than its own timeout, as Claude Code's hooks do
      const result = spawnSync('/bin/sh', ['-c', hook.command], { cwd: process.cwd(), env: hookEnv, input: payload(event, extra), encoding: 'utf8', timeout: (hook.timeout ?? 600) * 1000 });
      if (result.status === 2) {
        blocks.push((result.stderr || result.stdout || '').trim());
        continue;
      }
      try {
        const reply = JSON.parse(result.stdout || '{}');
        if (reply.decision === 'block' && reply.reason) blocks.push(String(reply.reason));
      } catch {}
    }
    return blocks;
  };

  const statusLine = () => {
    if (settings.statusLine?.type !== 'command') return;
    const input = JSON.stringify({ hook_event_name: 'Status', session_id: sessionId, transcript_path: transcript, cwd: process.cwd(), model: { id: model, display_name: 'Haiku' }, workspace: { current_dir: process.cwd(), project_dir: process.cwd() }, version: behavior.version, cost: { total_cost_usd: costUsd, total_duration_ms: 0, total_api_duration_ms: 0, total_lines_added: 0, total_lines_removed: 0 } });
    // deadline: a status line command gets a bounded time to answer
    spawnSync('/bin/sh', ['-c', settings.statusLine.command], { cwd: process.cwd(), env: hookEnv, input, encoding: 'utf8', timeout: 10000 });
  };

  const answer = (text) => {
    work(behavior.delayMs.turn);
    const message = { id: `msg_${randomUUID().replace(/-/g, '')}`, type: 'message', role: 'assistant', model, content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: usage() };
    append({ type: 'assistant', message });
    costUsd += 0.0001;
    process.stdout.write(`\r\n⏺ ${text}\r\n`);
    statusLine();
  };

  const turn = (prompt) => {
    const promptId = randomUUID();
    const blockedPrompt = runHooks('UserPromptSubmit', { prompt, prompt_id: promptId });
    append({ type: 'user', promptId, message: { role: 'user', content: prompt } });
    if (blockedPrompt.length) return;
    answer(prompt);
    let stopHookActive = false;
    for (let held = 0; held <= 8; held++) {
      const reasons = runHooks('Stop', { stop_hook_active: stopHookActive, prompt_id: promptId });
      if (!reasons.length || held === 8) break;
      const reason = reasons.join('\n');
      append({ type: 'user', promptId, isMeta: true, message: { role: 'user', content: `Stop hook feedback:\n${reason}` } });
      answer(reason);
      stopHookActive = true;
    }
    process.stdout.write('\r\n> ');
  };

  const drain = () => {
    if (busy) return;
    busy = true;
    while (wakes.length) turn(wakes.shift());
    busy = false;
  };

  const end = () => {
    runHooks('SessionEnd', { reason: 'other' });
    for (const child of background) child.kill('SIGTERM');
    process.exit(0);
  };

  for (const signal of ['SIGTERM', 'SIGHUP', 'SIGINT']) process.on(signal, end);
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  process.stdout.write(`\r\n Claude Code v${behavior.version}\r\n ${model} · ${process.cwd()}\r\n\r\n> `);
  process.stdout.write('\r\n  ? for shortcuts\r\n');
  runHooks('SessionStart', { source: 'startup', model });

  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    const clean = chunk.replace(/\x1b\[20[01]~/g, '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
    for (const character of clean) {
      if (character === '\x03' || character === '\x04') return end();
      if (character === '\r' || character === '\n') {
        const prompt = typed.trim();
        typed = '';
        if (prompt === '/exit' || prompt === '/quit') return end();
        if (prompt) {
          wakes.push(prompt);
          drain();
        }
        continue;
      }
      if (character === '\x7f') typed = typed.slice(0, -1);
      else typed += character;
    }
  });
  process.stdin.on('end', end);
}

if (args.includes('--version') || args.includes('-v')) printVersion();
else if (args[0] === 'auth' && args[1] === 'status') printAuthStatus();
else if (args.includes('-p') || args.includes('--print')) runJob();
else runSession();
