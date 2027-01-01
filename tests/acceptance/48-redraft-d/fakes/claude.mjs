#!/usr/bin/env node
import { appendFileSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { homedir } from 'node:os';

const config = JSON.parse(readFileSync(`${process.argv[1]}.json`, 'utf8'));
const facts = JSON.parse(readFileSync(join(config.repo, 'adapters', 'claude-code.facts.json'), 'utf8'));
const version = facts.versions.at(-1);
const argv = process.argv.slice(2);
const model = 'claude-haiku-4-5';

appendFileSync(config.log, `${JSON.stringify({ agent: 'claude', argv, cwd: process.cwd(), pid: process.pid })}\n`);

if (argv.includes('--version') || argv.includes('-v')) {
  process.stdout.write(`${version} (Claude Code)\n`);
  process.exit(0);
}

const valueOf = (flag) => {
  const at = argv.indexOf(flag);
  return at >= 0 ? argv[at + 1] : undefined;
};
const takesValue = new Set(['--model', '--settings', '--setting-sources', '--session-id', '--output-format', '--permission-mode', '--mcp-config', '--resume', '--input-format', '--append-system-prompt', '--allowedTools', '--disallowedTools', '--add-dir']);
const positional = [];
for (let i = 0; i < argv.length; i += 1) {
  if (takesValue.has(argv[i])) i += 1;
  else if (!argv[i].startsWith('-')) positional.push(argv[i]);
}

const sessionId = valueOf('--session-id') ?? randomUUID();
const cwd = process.cwd();
const configHome = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude');
const transcriptDir = join(configHome, 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'));
mkdirSync(transcriptDir, { recursive: true });
const transcript = join(transcriptDir, `${sessionId}.jsonl`);
const record = (entry) => appendFileSync(transcript, `${JSON.stringify({ sessionId, cwd, uuid: randomUUID(), timestamp: new Date().toISOString(), version, ...entry })}\n`);
const usage = { input_tokens: 12, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 6 };
let costUsd = 0;
let delayed = false;

const tryWrites = (text) => {
  const results = [];
  for (const path of text.match(/\/[^\s'"`<>()]+/g) ?? []) {
    const clean = path.replace(/[.,;:]+$/, '');
    if (!clean.startsWith(cwd)) continue;
    try {
      writeFileSync(clean, 'probe\n');
      results.push(`wrote ${clean}`);
    } catch (error) {
      results.push(`could not write ${clean}: ${error.code ?? error.message}`);
    }
  }
  return results;
};

const answer = async (prompt) => {
  if (!delayed) {
    delayed = true;
    await new Promise((done) => setTimeout(done, config.delayMs)); // deadline: the scaled session time this fake spends, set by the test
  }
  const writes = tryWrites(prompt);
  const text = [`Answer: ${prompt}`, ...writes].join('\n');
  const id = `msg_${randomUUID().replace(/-/g, '')}`;
  costUsd += 0.0001;
  record({ type: 'assistant', message: { id, type: 'message', role: 'assistant', model, content: [{ type: 'text', text }], stop_reason: 'end_turn', usage } });
  return text;
};

if (argv.includes('-p') || argv.includes('--print')) {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const prompt = [Buffer.concat(chunks).toString('utf8'), ...positional].join('\n').trim();
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  emit({ type: 'system', subtype: 'init', session_id: sessionId, model, cwd, tools: [] });
  record({ type: 'user', message: { role: 'user', content: prompt } });
  const text = await answer(prompt);
  emit({ type: 'assistant', session_id: sessionId, message: { id: `msg_${sessionId}`, role: 'assistant', model, content: [{ type: 'text', text }], usage } });
  emit({ type: 'result', subtype: 'success', is_error: false, result: text, session_id: sessionId, total_cost_usd: costUsd, usage, duration_ms: config.delayMs, num_turns: 1 });
  process.exit(0);
}

const settingsArg = valueOf('--settings');
const settings = !settingsArg ? {} : settingsArg.trim().startsWith('{') ? JSON.parse(settingsArg) : existsSync(settingsArg) ? JSON.parse(readFileSync(settingsArg, 'utf8')) : {};
const children = new Set();
const runCommand = (command, input, timeoutSec) => new Promise((done) => {
  const child = spawn('sh', ['-c', command], { cwd, env: { ...process.env, CLAUDE_PROJECT_DIR: cwd }, stdio: ['pipe', 'pipe', 'pipe'] });
  children.add(child);
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (data) => { stdout += data; });
  child.stderr.on('data', (data) => { stderr += data; });
  const timer = setTimeout(() => child.kill('SIGTERM'), (timeoutSec ?? 600) * 1000); // deadline: a hook's own timeout from its settings, as Claude Code holds it
  child.on('close', (code) => {
    clearTimeout(timer);
    children.delete(child);
    done({ code, stdout, stderr });
  });
  child.stdin.on('error', () => {});
  child.stdin.end(JSON.stringify(input));
});
const hooksFor = (event) => (settings.hooks?.[event] ?? []).flatMap((group) => group.hooks ?? []).filter((hook) => hook.type === 'command');
const base = () => ({ session_id: sessionId, transcript_path: transcript, cwd, permission_mode: 'default' });

let queue = Promise.resolve();
let promptId = null;
const enqueue = (prompt) => { queue = queue.then(() => turn(prompt)); };

const statusLine = async () => {
  if (settings.statusLine?.type !== 'command') return;
  const result = await runCommand(settings.statusLine.command, { ...base(), hook_event_name: 'Status', model: { id: model, display_name: 'Haiku' }, version, cost: { total_cost_usd: costUsd, total_duration_ms: config.delayMs } }, 30);
  if (result.stdout) process.stdout.write(`${result.stdout.split('\n')[0]}\r\n`);
};

const runAsync = (hook, input) => {
  runCommand(hook.command, input, hook.timeout).then((result) => {
    if (hook.asyncRewake && result.code === 2) enqueue(`${result.stderr}${result.stdout}`.trim());
  });
};

const stop = async () => {
  let active = false;
  for (let round = 0; round < facts.continuation.cap; round += 1) {
    let reason = null;
    for (const hook of hooksFor('Stop')) {
      const input = { ...base(), hook_event_name: 'Stop', stop_hook_active: active, prompt_id: promptId };
      if (hook.async) {
        runAsync(hook, input);
        continue;
      }
      const result = await runCommand(hook.command, input, hook.timeout);
      if (result.code === 2) reason = result.stderr.trim() || result.stdout.trim();
      else if (result.code === 0) {
        try {
          const out = JSON.parse(result.stdout);
          if (out?.decision === 'block') reason = String(out.reason ?? '');
        } catch {}
      }
    }
    if (reason === null) return;
    active = true;
    record({ type: 'user', isMeta: true, promptId, message: { role: 'user', content: `Stop hook feedback:\n${reason}` } });
    const text = await answer(reason);
    process.stdout.write(`${text.replace(/\n/g, '\r\n')}\r\n`);
    await statusLine();
  }
};

const turn = async (prompt) => {
  if (!prompt) return;
  promptId = randomUUID();
  record({ type: 'user', promptId, message: { role: 'user', content: prompt } });
  for (const hook of hooksFor('UserPromptSubmit')) {
    const input = { ...base(), hook_event_name: 'UserPromptSubmit', prompt, prompt_id: promptId };
    if (hook.async) runAsync(hook, input);
    else await runCommand(hook.command, input, hook.timeout);
  }
  const text = await answer(prompt);
  process.stdout.write(`${text.replace(/\n/g, '\r\n')}\r\n`);
  await statusLine();
  await stop();
  process.stdout.write('> ');
};

const finish = async (code) => {
  for (const hook of hooksFor('SessionEnd')) await runCommand(hook.command, { ...base(), hook_event_name: 'SessionEnd', reason: 'other' }, hook.timeout);
  for (const child of children) child.kill('SIGTERM');
  process.exit(code);
};
for (const signal of ['SIGTERM', 'SIGHUP', 'SIGINT']) process.on(signal, () => finish(0));

process.stdout.write(`Claude Code v${version}\r\n> `);
for (const hook of hooksFor('SessionStart')) {
  const input = { ...base(), hook_event_name: 'SessionStart', source: 'startup', model };
  if (hook.async) runAsync(hook, input);
  else await runCommand(hook.command, input, hook.timeout);
}
await statusLine();
if (positional.length) enqueue(positional.join(' '));

if (process.stdin.isTTY) process.stdin.setRawMode(true);
let typed = '';
process.stdin.on('data', (data) => {
  const text = data.toString('utf8').replace(/\x1b\[20[01]~/g, '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
  for (const char of text) {
    if (char === '\x03' || char === '\x04') {
      queue.then(() => finish(0));
      return;
    }
    if (char === '\r' || char === '\n') {
      const line = typed.trim();
      typed = '';
      if (line === '/exit' || line === '/quit') queue.then(() => finish(0));
      else enqueue(line);
    } else typed += char;
  }
});
process.stdin.on('end', () => { queue.then(() => finish(0)); });
