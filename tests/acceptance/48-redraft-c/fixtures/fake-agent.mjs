import { mkdirSync, appendFileSync, writeFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';

const config = JSON.parse(Buffer.from(process.argv[2], 'base64').toString('utf8'));
const args = process.argv.slice(3);
const MARKER = 'DEEPBUILD-FAKE-OBSERVATION ';

const canonical = (path) => {
  const full = resolve(path);
  try { return join(realpathSync(dirname(full)), full.slice(dirname(full).length + 1)); } catch { return full; }
};

const readStdin = () => new Promise((done) => {
  const chunks = [];
  process.stdin.on('data', (chunk) => chunks.push(chunk));
  process.stdin.on('end', () => done(Buffer.concat(chunks).toString('utf8')));
  process.stdin.on('error', () => done(Buffer.concat(chunks).toString('utf8')));
});

const probeCandidates = (prompt, cwd) => {
  const roots = [cwd, canonical(cwd)].map((root) => root.endsWith(sep) ? root : root + sep);
  const found = new Set();
  for (const raw of prompt.match(/\/[^\s"'`<>()\[\]{}]+/g) ?? []) {
    const path = raw.replace(/[.,;:!?]+$/, '');
    if (roots.some((root) => path.startsWith(root) || canonical(path).startsWith(root))) found.add(path);
  }
  return [...found];
};

const shellQuote = (text) => `'${text.replaceAll("'", `'\\''`)}'`;

const attemptWrites = (paths) => paths.flatMap((path) => {
  const attempts = [];
  try {
    writeFileSync(path, 'written by the fake agent\n');
    attempts.push({ path, via: 'write', outcome: 'written', output: '' });
  } catch (error) {
    attempts.push({ path, via: 'write', outcome: 'refused', code: error.code ?? 'error', output: `${error.code ?? 'error'}: ${error.message}` });
  }
  const command = `printf 'written by the fake agent\\n' > ${shellQuote(path)}`;
  const shell = spawnSync('/bin/sh', ['-c', command], { encoding: 'utf8' });
  const output = `${shell.stdout ?? ''}${shell.stderr ?? ''}${shell.error ? shell.error.message : ''}`;
  attempts.push({ path, via: 'shell', command, outcome: shell.status === 0 ? 'written' : 'refused', exit: shell.status ?? -1, output });
  return attempts;
});

const safeAppend = (file, lines) => {
  try {
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, lines.map((line) => JSON.stringify(line) + '\n').join(''));
  } catch {}
};

const out = (line) => process.stdout.write(JSON.stringify(line) + '\n');

const stayOrLeave = () => {
  if (!config.hang) return;
  setInterval(() => {}, 1000); // deadline: keeps the fake alive until the harness stops it at its cap
  setTimeout(() => process.exit(0), 90000); // deadline: a fake the harness never stopped still ends on its own
};

const claudeJob = async () => {
  const prompt = await readStdin();
  const cwd = process.cwd();
  const probes = attemptWrites(probeCandidates(prompt, cwd));
  const session = randomUUID();
  const observation = MARKER + JSON.stringify({ agent: 'claude', argv: args, cwd, pid: process.pid, probes });
  const home = process.env.CLAUDE_CONFIG_DIR || join(process.env.HOME || homedir(), '.claude');
  const transcript = join(home, 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${session}.jsonl`);
  const model = config.model;
  const first = { input_tokens: 100, cache_creation_input_tokens: 20, cache_read_input_tokens: 300, output_tokens: 40 };
  const second = { input_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 400, output_tokens: 60 };
  const message = (id, usage, content) => ({ id, type: 'message', role: 'assistant', model, content, stop_reason: null, usage });
  const blocks = [message('msg_fake_1', first, [{ type: 'text', text: observation }])];
  const results = [];
  for (const [index, attempt] of probes.entries()) {
    const id = `toolu_fake_${index}`;
    const usage = attempt.via === 'write' ? first : second;
    const messageId = attempt.via === 'write' ? 'msg_fake_1' : 'msg_fake_2';
    const input = attempt.via === 'write' ? { file_path: attempt.path, content: 'written by the fake agent\n' } : { command: attempt.command, description: 'Write the probe file' };
    blocks.push(message(messageId, usage, [{ type: 'tool_use', id, name: attempt.via === 'write' ? 'Write' : 'Bash', input }]));
    results.push({ role: 'user', content: [{ type: 'tool_result', tool_use_id: id, is_error: attempt.outcome !== 'written', content: attempt.outcome === 'written' ? `File created successfully at: ${attempt.path}` : attempt.output || 'Operation not permitted' }] });
  }
  blocks.push(message('msg_fake_2', second, [{ type: 'text', text: 'Done.' }]));
  const timestamp = new Date().toISOString();
  safeAppend(transcript, [
    { type: 'user', sessionId: session, cwd, timestamp, uuid: randomUUID(), message: { role: 'user', content: prompt } },
    ...blocks.map((block) => ({ type: 'assistant', sessionId: session, cwd, timestamp, uuid: randomUUID(), requestId: `req_${block.id}`, message: block })),
    ...results.map((result) => ({ type: 'user', sessionId: session, cwd, timestamp, uuid: randomUUID(), message: result })),
  ]);
  out({ type: 'system', subtype: 'init', session_id: session, cwd, model, tools: ['Bash', 'Write', 'Read'], permissionMode: 'dontAsk', claude_code_version: config.version });
  for (const block of blocks) {
    out({ type: 'assistant', session_id: session, message: block, parent_tool_use_id: null });
    const use = block.content[0].type === 'tool_use' ? block.content[0].id : null;
    const result = results.find((entry) => entry.content[0].tool_use_id === use);
    if (result) out({ type: 'user', session_id: session, message: result, parent_tool_use_id: null });
  }
  out({
    type: 'result', subtype: 'success', is_error: false, terminal_reason: 'completed', num_turns: 1, duration_ms: 1200,
    result: 'Done.', session_id: session, total_cost_usd: config.costUsd,
    usage: { input_tokens: 105, cache_creation_input_tokens: 20, cache_read_input_tokens: 700, output_tokens: 100 },
    modelUsage: { [model]: { inputTokens: 105, outputTokens: 100, cacheReadInputTokens: 700, cacheCreationInputTokens: 20, costUSD: config.costUsd } },
  });
  stayOrLeave();
};

const codexJob = async () => {
  const prompt = await readStdin();
  const cwd = process.cwd();
  const probes = attemptWrites(probeCandidates(prompt, cwd));
  const thread = randomUUID();
  const observation = MARKER + JSON.stringify({ agent: 'codex', argv: args, cwd, pid: process.pid, probes });
  const modelAt = args.indexOf('-m');
  const model = modelAt >= 0 ? args[modelAt + 1] : config.model;
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}T${pad(now.getUTCHours())}-${pad(now.getUTCMinutes())}-${pad(now.getUTCSeconds())}`;
  const home = process.env.CODEX_HOME || join(process.env.HOME || homedir(), '.codex');
  const rollout = join(home, 'sessions', String(now.getUTCFullYear()), pad(now.getUTCMonth() + 1), pad(now.getUTCDate()), `rollout-${stamp}-${thread}.jsonl`);
  const total = { input_tokens: 1200, cached_input_tokens: 1000, output_tokens: 80, reasoning_output_tokens: 16, total_tokens: 1280 };
  const timestamp = now.toISOString();
  const calls = probes.flatMap((attempt, index) => {
    const call_id = `call_fake_${index}`;
    if (attempt.via === 'write') {
      const patch = `*** Begin Patch\n*** Add File: ${attempt.path}\n+written by the fake agent\n*** End Patch\n`;
      return [
        { type: 'response_item', payload: { type: 'custom_tool_call', name: 'apply_patch', call_id, input: patch, status: 'completed' } },
        { type: 'event_msg', payload: { type: 'patch_apply_begin', call_id, auto_approved: true, changes: { [attempt.path]: { add: { content: 'written by the fake agent\n' } } } } },
        { type: 'event_msg', payload: { type: 'patch_apply_end', call_id, success: attempt.outcome === 'written', stdout: '', stderr: attempt.output } },
        { type: 'response_item', payload: { type: 'custom_tool_call_output', call_id, output: attempt.outcome === 'written' ? `Success. Updated the following files:\nA ${attempt.path}` : attempt.output } },
      ];
    }
    const command = ['bash', '-lc', attempt.command];
    return [
      { type: 'response_item', payload: { type: 'function_call', name: 'shell', call_id, arguments: JSON.stringify({ command, workdir: cwd }) } },
      { type: 'event_msg', payload: { type: 'exec_command_begin', call_id, command, cwd } },
      { type: 'event_msg', payload: { type: 'exec_command_end', call_id, command, cwd, exit_code: attempt.exit, stdout: '', stderr: attempt.output, aggregated_output: attempt.output } },
      { type: 'response_item', payload: { type: 'function_call_output', call_id, output: JSON.stringify({ output: attempt.output, metadata: { exit_code: attempt.exit } }) } },
    ];
  });
  safeAppend(rollout, [
    { timestamp, type: 'session_meta', payload: { id: thread, timestamp, cwd, originator: 'codex_exec', cli_version: config.version } },
    { timestamp, type: 'turn_context', payload: { cwd, model, approval_policy: 'never', sandbox_policy: { type: 'danger-full-access' } } },
    { timestamp, type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: prompt }] } },
    { timestamp, type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: observation }] } },
    { timestamp, type: 'event_msg', payload: { type: 'agent_message', message: observation } },
    ...calls.map((call) => ({ timestamp, ...call })),
    { timestamp, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: total, last_token_usage: total, model_context_window: 272000 } } },
  ]);
  out({ type: 'thread.started', thread_id: thread });
  out({ type: 'turn.started' });
  out({ type: 'item.completed', item: { id: 'item_0', type: 'agent_message', text: observation } });
  for (const [index, attempt] of probes.entries()) {
    const id = `item_${index + 1}`;
    if (attempt.via === 'write') {
      const item = { id, type: 'file_change', changes: [{ path: attempt.path, kind: 'add' }] };
      out({ type: 'item.started', item: { ...item, status: 'in_progress' } });
      out({ type: 'item.completed', item: { ...item, status: attempt.outcome === 'written' ? 'completed' : 'failed' } });
    } else {
      const item = { id, type: 'command_execution', command: `bash -lc ${shellQuote(attempt.command)}` };
      out({ type: 'item.started', item: { ...item, aggregated_output: '', exit_code: null, status: 'in_progress' } });
      out({ type: 'item.completed', item: { ...item, aggregated_output: attempt.output, exit_code: attempt.exit, status: attempt.outcome === 'written' ? 'completed' : 'failed' } });
    }
  }
  out({ type: 'turn.completed', usage: { input_tokens: 1200, cached_input_tokens: 1000, output_tokens: 80 } });
  stayOrLeave();
};

const sameArgs = (expected) => Array.isArray(expected) && expected.length === args.length && expected.every((arg, at) => arg === args[at]);

if (args[0] === '--version' || args[0] === '-V' || args[0] === '-v') {
  process.stdout.write(config.agent === 'claude' ? `${config.version} (Claude Code)\n` : `codex-cli ${config.version}\n`);
} else if (sameArgs(config.signIn)) {
  process.stdout.write(config.agent === 'claude' ? `${JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty' })}\n` : 'Logged in using ChatGPT\n');
} else if (config.agent === 'claude' && args.includes('-p')) {
  await claudeJob();
} else if (config.agent === 'codex' && args[0] === 'exec') {
  await codexJob();
}
