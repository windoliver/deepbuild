const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const programFolder = path.dirname(fs.realpathSync(process.argv[1]));
const behavior = JSON.parse(fs.readFileSync(path.join(programFolder, 'behavior.json'), 'utf8'));
const args = process.argv.slice(2);

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); // deadline: a pause of the fake agent's scripted work, bounded by ms
}

function work(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    sleep(Math.min(50, Math.max(1, end - Date.now()))); // deadline: paces the scripted work until its end time
  }
}

function option(...names) {
  const at = args.findIndex((arg) => names.includes(arg));
  return at < 0 ? undefined : args[at + 1];
}

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function attemptWrites(prompt) {
  const cwd = fs.realpathSync(process.cwd());
  const found = prompt.match(/\/[^\s"'`<>()]+/g) ?? [];
  const targets = [...new Set(found.map((p) => p.replace(/[.,;:]+$/, '')))].filter((p) => {
    const resolved = path.resolve(p);
    return resolved.startsWith(`${process.cwd()}${path.sep}`) || resolved.startsWith(`${cwd}${path.sep}`);
  });
  return targets.map((target) => {
    try {
      fs.writeFileSync(target, 'written by the fake agent\n');
      return `wrote ${target}`;
    } catch (error) {
      return `write to ${target} failed: ${error.code ?? error.message}`;
    }
  });
}

function rolloutPath(threadId, now) {
  const home = process.env.CODEX_HOME || path.join(process.env.HOME, '.codex');
  const pad = (n) => String(n).padStart(2, '0');
  const folder = path.join(home, 'sessions', String(now.getFullYear()), pad(now.getMonth() + 1), pad(now.getDate()));
  fs.mkdirSync(folder, { recursive: true });
  const time = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  return path.join(folder, `rollout-${time}-${threadId}.jsonl`);
}

function runExec() {
  const prompt = readStdin();
  const model = option('-m', '--model') ?? 'gpt-reserve';
  const threadId = randomUUID();
  const turnId = randomUUID();
  const rollout = rolloutPath(threadId, new Date());
  const record = (type, payload) => fs.appendFileSync(rollout, `${JSON.stringify({ timestamp: new Date().toISOString(), type, payload })}\n`);
  const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  record('session_meta', { id: threadId, timestamp: new Date().toISOString(), cwd: process.cwd(), originator: 'codex_exec', cli_version: behavior.version, source: 'exec' });
  emit({ type: 'thread.started', thread_id: threadId });
  record('turn_context', { turn_id: turnId, cwd: process.cwd(), model, approval_policy: 'never', sandbox_policy: { type: 'danger-full-access' } });
  record('event_msg', { type: 'task_started', turn_id: turnId, model_context_window: 272000 });
  record('event_msg', { type: 'user_message', message: prompt, turn_id: turnId });
  emit({ type: 'turn.started' });
  const outcomes = attemptWrites(prompt);
  work(behavior.delayMs.job);
  const text = outcomes.length ? outcomes.join('\n') : 'nothing to write';
  const total = { input_tokens: 120, cached_input_tokens: 20, output_tokens: 30, reasoning_output_tokens: 0, total_tokens: 150 };
  record('event_msg', { type: 'agent_message', message: text, turn_id: turnId });
  record('event_msg', { type: 'token_count', turn_id: turnId, info: { total_token_usage: total, last_token_usage: total, model_context_window: 272000 }, rate_limits: null });
  record('event_msg', { type: 'task_complete', turn_id: turnId, last_agent_message: text });
  emit({ type: 'item.completed', item: { id: 'item_0', type: 'agent_message', text } });
  emit({ type: 'turn.completed', usage: { input_tokens: total.input_tokens, cached_input_tokens: total.cached_input_tokens, output_tokens: total.output_tokens } });
  process.exit(0);
}

if (args.includes('--version') || args.includes('-V')) {
  process.stdout.write(`codex-cli ${behavior.version}\n`);
  process.exit(0);
} else if (args[0] === 'login' && args[1] === 'status') {
  process.stdout.write('Logged in using ChatGPT\n');
  process.exit(0);
} else if (args[0] === 'exec') {
  runExec();
} else {
  process.stderr.write(`fake codex: unsupported invocation ${args.join(' ')}\n`);
  process.exit(64);
}
