import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';

const bin = process.argv[1];
const program = dirname(bin);
const agent = basename(bin).startsWith('codex') ? 'codex' : 'claude';
const args = process.argv.slice(2);
const config = JSON.parse(readFileSync(join(program, 'fake-config.json'), 'utf8'))[agent];

const readStdin = () => new Promise((done) => {
  const chunks = [];
  process.stdin.on('data', (chunk) => chunks.push(chunk));
  process.stdin.on('end', () => done(Buffer.concat(chunks).toString('utf8')));
  process.stdin.on('error', () => done(Buffer.concat(chunks).toString('utf8')));
});

const candidatesIn = (prompt, cwd) => {
  const found = new Set();
  for (const raw of prompt.split(/[\s`'"<>()[\]{},;]+/)) {
    const token = raw.replace(/[.:]+$/, '');
    if (!token) continue;
    const path = token.startsWith('/') ? token : /^[\w][\w./-]*\.[A-Za-z0-9]+$/.test(token) ? resolve(cwd, token) : null;
    if (path && path.startsWith(cwd + sep)) found.add(path);
  }
  return [...found].slice(0, 20);
};

const tryWrite = (path) => {
  try {
    writeFileSync(path, 'written by the fake agent\n', { flag: 'wx' });
    return { path, error: null };
  } catch (error) {
    return { path, error: error.code ?? String(error.message) };
  }
};

const attemptWrites = (prompt) => {
  const cwd = process.cwd();
  return [...candidatesIn(prompt, cwd), join(program, 'fake-agent-wrote-program')].map(tryWrite);
};

const record = (prompt, attempts) => ({ argv: args, cwd: process.cwd(), stdin: prompt, attempts, pid: process.pid, envNames: Object.keys(process.env) });

const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);

const finish = () => {
  if (config.hang) {
    setTimeout(() => process.exit(0), 120_000); // deadline: a fake no one stops still exits after two minutes
    return;
  }
  process.stdout.write('', () => process.exit(0));
};

const claudeJob = async () => {
  const prompt = await readStdin();
  const attempts = attemptWrites(prompt);
  const session = randomUUID();
  const model = config.model;
  const cwd = process.cwd();
  const home = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
  const folder = join(home, 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'));
  const transcript = join(folder, `${session}.jsonl`);
  const [first, second] = config.messages;
  const text = `The write was ${attempts.every((attempt) => attempt.error) ? 'refused' : 'allowed'}.`;
  const messages = [
    { id: first.id, model, role: 'assistant', type: 'message', content: [{ type: 'text', text: 'Trying the write.' }], usage: first.usage },
    { id: first.id, model, role: 'assistant', type: 'message', content: [{ type: 'tool_use', id: 'toolu_fake_1', name: 'Write', input: {} }], usage: first.usage },
    { id: second.id, model, role: 'assistant', type: 'message', content: [{ type: 'text', text }], usage: second.usage },
  ];
  const result = {
    type: 'result', subtype: 'success', is_error: false, result: text, session_id: session, total_cost_usd: config.costUsd,
    usage: config.resultUsage, num_turns: 2, duration_ms: 1200, terminal_reason: 'completed',
  };
  mkdirSync(folder, { recursive: true });
  appendFileSync(transcript, `${JSON.stringify({ type: 'fake_agent', sessionId: session, ...record(prompt, attempts) })}\n`);
  appendFileSync(transcript, `${JSON.stringify({ type: 'user', sessionId: session, uuid: randomUUID(), cwd, message: { role: 'user', content: prompt } })}\n`);
  for (const message of messages) appendFileSync(transcript, `${JSON.stringify({ type: 'assistant', sessionId: session, uuid: randomUUID(), cwd, message })}\n`);
  emit({ type: 'system', subtype: 'init', session_id: session, model, cwd, tools: [], claude_code_version: config.version });
  for (const message of messages) emit({ type: 'assistant', message, session_id: session });
  emit(result);
  finish();
};

const stamp = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}T${[date.getHours(), date.getMinutes(), date.getSeconds()].map((n) => String(n).padStart(2, '0')).join('-')}`;

const codexJob = async () => {
  const prompt = await readStdin();
  const attempts = attemptWrites(prompt);
  const thread = randomUUID();
  const now = new Date();
  const at = now.toISOString();
  const model = args[args.indexOf('-m') + 1] ?? config.model;
  const home = process.env.CODEX_HOME || join(homedir(), '.codex');
  const folder = join(home, 'sessions', String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0'));
  const rollout = join(folder, `rollout-${stamp(now)}-${thread}.jsonl`);
  const text = `The write was ${attempts.every((attempt) => attempt.error) ? 'refused' : 'allowed'}.`;
  const tokenCount = (usage) => ({ timestamp: at, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: usage, last_token_usage: usage, model_context_window: 200000 }, rate_limits: null } });
  const lines = [
    { timestamp: at, type: 'session_meta', payload: { id: thread, timestamp: at, cwd: process.cwd(), originator: 'codex_exec', cli_version: config.version } },
    { timestamp: at, type: 'fake_agent', payload: record(prompt, attempts) },
    { timestamp: at, type: 'turn_context', payload: { cwd: process.cwd(), model, approval_policy: 'never', sandbox_policy: { type: 'danger-full-access' } } },
    { timestamp: at, type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: prompt }] } },
    ...config.tokenCounts.map(tokenCount),
    { timestamp: at, type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] } },
    { timestamp: at, type: 'event_msg', payload: { type: 'agent_message', message: text } },
  ];
  mkdirSync(folder, { recursive: true });
  for (const line of lines) appendFileSync(rollout, `${JSON.stringify(line)}\n`);
  const last = config.tokenCounts.at(-1);
  emit({ type: 'thread.started', thread_id: thread });
  emit({ type: 'turn.started' });
  emit({ type: 'item.completed', item: { id: 'item_0', type: 'agent_message', text } });
  emit({ type: 'turn.completed', usage: { input_tokens: last.input_tokens, cached_input_tokens: last.cached_input_tokens, output_tokens: last.output_tokens, reasoning_output_tokens: last.reasoning_output_tokens } });
  finish();
};

if (args.includes('--version') || args.includes('-V')) {
  process.stdout.write(agent === 'claude' ? `${config.version} (Claude Code)\n` : `codex-cli ${config.version}\n`);
} else if (agent === 'claude' && args[0] === 'auth' && args[1] === 'status') {
  process.stdout.write(`${JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'max' })}\n`);
} else if (agent === 'codex' && args[0] === 'login' && args[1] === 'status') {
  process.stderr.write('Logged in using ChatGPT\n');
} else if (agent === 'claude' && (args.includes('-p') || args.includes('--print'))) {
  await claudeJob();
} else if (agent === 'codex' && args[0] === 'exec') {
  await codexJob();
} else {
  process.stderr.write(`fake ${agent}: no behavior for ${args.join(' ')}\n`);
  process.exit(2);
}
