import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const [dir, ...args] = process.argv.slice(2);
const model = JSON.parse(readFileSync(join(dir, 'model.json'), 'utf8'));
const log = (entry) => appendFileSync(join(dir, 'calls.jsonl'), `${JSON.stringify({ pid: process.pid, at: Date.now(), ...entry })}\n`);
const flag = (name) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined; };
const MODEL = 'claude-haiku-5-5';

if (args.includes('--version')) {
  console.log(`${model.version} (Claude Code)`);
  process.exit(0);
}
if (args[0] === 'auth') {
  console.log(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'max' }));
  process.exit(0);
}
if (!process.stdin.isTTY) {
  console.error('Error: Raw mode is not supported on the current process.stdin.');
  process.exit(1);
}

const sessionId = randomUUID();
const cwd = process.cwd();
const home = process.env.CLAUDE_CONFIG_DIR || join(process.env.HOME ?? homedir(), '.claude');
const transcript = join(home, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'), `${sessionId}.jsonl`);
mkdirSync(dirname(transcript), { recursive: true });
writeFileSync(transcript, '');
let settings = {};
try { settings = JSON.parse(readFileSync(flag('--settings'), 'utf8')); } catch {}
const started = Date.now();
let spent = 0;
let turnsTaken = 0;
let ended = false;
let parent = null;
log({ argv: args, sessionId, transcript });

const write = (entry) => {
  const uuid = randomUUID();
  appendFileSync(transcript, `${JSON.stringify({ parentUuid: parent, isSidechain: false, userType: 'external', cwd, sessionId, version: model.version, uuid, timestamp: new Date().toISOString(), ...entry })}\n`);
  parent = uuid;
};
const screen = (text) => process.stdout.write(`${text.replace(/\n/g, '\r\n')}\r\n`);

function statusLine() {
  const command = settings.statusLine?.command;
  if (!command) return;
  spawnSync('/bin/sh', ['-c', command], { cwd, input: JSON.stringify({
    hook_event_name: 'Status', session_id: sessionId, transcript_path: transcript, cwd, model: { id: MODEL, display_name: 'Haiku 5.5' }, version: model.version,
    workspace: { current_dir: cwd, project_dir: cwd }, cost: { total_cost_usd: Math.round(spent * 100) / 10_000, total_duration_ms: Date.now() - started, total_api_duration_ms: spent * 500, total_lines_added: 0, total_lines_removed: 0 },
  }) });
}

function message(content) {
  spent += 1;
  const id = `msg_${randomUUID().replace(/-/g, '')}`;
  for (const block of content) write({ type: 'assistant', requestId: `req_${randomUUID()}`, message: { id, type: 'message', role: 'assistant', model: MODEL, content: [block], stop_reason: null, usage: { input_tokens: 1200, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 80 } } });
  statusLine();
}

function runHook(command, payload) {
  return new Promise((done) => {
    let stdout = '', stderr = '';
    const child = spawn('/bin/sh', ['-c', command], { cwd, env: { ...process.env, CLAUDE_PROJECT_DIR: cwd }, stdio: ['pipe', 'pipe', 'pipe'] });
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    child.stdin.on('error', () => {});
    child.on('error', () => done({ code: null, stdout, stderr }));
    child.on('close', (code) => done({ code, stdout, stderr }));
    child.stdin.end(JSON.stringify(payload));
  });
}

async function fire(event, extra = {}) {
  const payload = { session_id: sessionId, transcript_path: transcript, cwd, permission_mode: 'default', hook_event_name: event, ...extra };
  const hooks = (settings.hooks?.[event] ?? []).flatMap((group) => (group.hooks ?? []).filter((hook) => hook.type === 'command' && hook.command));
  const results = [];
  for (const hook of hooks) results.push(await runHook(hook.command, payload));
  return results;
}

function blocked(results) {
  for (const { code, stdout, stderr } of results) {
    if (code === 2) return stderr.trim() || 'Blocked by a hook.';
    try {
      const reply = JSON.parse(stdout.trim());
      if (reply?.decision === 'block') return String(reply.reason ?? '');
      if (reply?.hookSpecificOutput?.permissionDecision === 'deny') return String(reply.hookSpecificOutput.permissionDecisionReason ?? 'Denied by a hook.');
    } catch {}
  }
  return null;
}

async function bash(command) {
  const id = `toolu_${randomUUID().replace(/-/g, '').slice(0, 24)}`;
  const input = { command, description: command };
  message([{ type: 'tool_use', id, name: 'Bash', input }]);
  screen(`● Bash(${command})`);
  const denied = blocked(await fire('PreToolUse', { tool_name: 'Bash', tool_input: input, tool_use_id: id }));
  if (denied !== null) {
    write({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, is_error: true, content: denied }] } });
    log({ denied: command });
    return;
  }
  const ran = spawnSync('/bin/sh', ['-c', command], { cwd, encoding: 'utf8', env: process.env });
  const failed = ran.status !== 0;
  write({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, is_error: failed, content: failed ? `Exit code ${ran.status}\n${ran.stdout}${ran.stderr}` : `${ran.stdout}${ran.stderr}` }] }, toolUseResult: { stdout: ran.stdout, stderr: ran.stderr, interrupted: false, isImage: false } });
  if (failed) await fire('PostToolUseFailure', { tool_name: 'Bash', tool_input: input, tool_use_id: id, error: `Exit code ${ran.status}`, is_interrupt: false });
  else await fire('PostToolUse', { tool_name: 'Bash', tool_input: input, tool_use_id: id, tool_response: { stdout: ran.stdout, stderr: ran.stderr, interrupted: false, isImage: false, noOutputExpected: false } });
  log({ ran: command, status: ran.status });
}

async function turn(words, kind) {
  if (ended) return;
  const began = Date.now();
  if (kind === 'prompt') {
    await fire('UserPromptSubmit', { prompt: words });
    write({ type: 'user', message: { role: 'user', content: words } });
  } else write({ type: 'user', isMeta: true, message: { role: 'user', content: `Stop hook feedback:\n${words}` } });
  const steps = model.turns[turnsTaken] ?? [{ say: 'There is nothing left in my script.' }];
  turnsTaken += 1;
  log({ turn: turnsTaken, kind, words });
  let last = '';
  for (const step of steps) {
    if (ended) return;
    if (typeof step.bash === 'string') await bash(step.bash);
    else if (typeof step.say === 'string') {
      last = step.say;
      message([{ type: 'text', text: step.say }]);
      screen(`● ${step.say}`);
    }
  }
  const results = await fire('Stop', { stop_hook_active: kind === 'stop', last_assistant_message: last });
  const reason = blocked(results);
  write({ type: 'system', subtype: 'stop_hook_summary', hookCount: results.length, hookInfos: [], hookErrors: [], preventedContinuation: false, stopReason: '', hasOutput: results.some((r) => r.stdout.trim()), level: 'suggestion' });
  log({ stopped: turnsTaken, last, blocked: reason });
  if (reason !== null && !ended) return turn(reason, 'stop');
  write({ type: 'system', subtype: 'turn_duration', durationMs: Date.now() - began, isMeta: false });
  process.stdout.write('> ');
}

async function end(reason) {
  if (ended) return;
  ended = true;
  log({ exit: reason });
  await fire('SessionEnd', { reason });
  process.exit(0);
}

process.on('SIGTERM', () => process.exit(143));
process.on('SIGHUP', () => process.exit(129));
process.stdin.setRawMode(true);
process.stdin.setEncoding('utf8');
await fire('SessionStart', { source: 'startup', model: MODEL });
process.stdout.write('\u001b[2J> ');
let buffer = '';
let queue = Promise.resolve();
process.stdin.on('data', (chunk) => {
  for (const character of chunk.replace(/\u001b\[[0-9;?]*[~A-Za-z]/g, '')) {
    if (character === '\r') {
      const line = buffer.trim();
      buffer = '';
      if (line === '/exit') { queue = queue.then(() => end('prompt_input_exit')); return; }
      if (line) queue = queue.then(() => turn(line, 'prompt')).catch((error) => log({ failed: String(error) }));
    } else if (character === '\u0004' && !buffer) { queue = queue.then(() => end('other')); return; }
    else if (character === '\u007f') buffer = buffer.slice(0, -1);
    else if (character === '\n' || character === '\t' || character >= ' ') buffer += character;
  }
});
process.stdin.on('end', () => { queue = queue.then(() => end('other')); });
process.stdin.on('error', () => {});
