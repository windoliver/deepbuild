#!/usr/bin/env node
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { homedir } from 'node:os';

const config = JSON.parse(readFileSync(`${process.argv[1]}.json`, 'utf8'));
const facts = JSON.parse(readFileSync(join(config.repo, 'adapters', 'codex.facts.json'), 'utf8'));
const version = facts.versions.at(-1);
const argv = process.argv.slice(2);

appendFileSync(config.log, `${JSON.stringify({ agent: 'codex', argv, cwd: process.cwd(), pid: process.pid })}\n`);

if (argv.includes('--version') || argv.includes('-V')) {
  process.stdout.write(`codex-cli ${version}\n`);
  process.exit(0);
}
if (argv[0] !== 'exec') {
  process.stderr.write(`fake codex runs only exec, not ${argv[0]}\n`);
  process.exit(2);
}

const modelAt = argv.indexOf('-m');
const model = modelAt >= 0 ? argv[modelAt + 1] : 'gpt-reserve';
const cwd = process.cwd();
const chunks = [];
if (argv.at(-1) === '-') for await (const chunk of process.stdin) chunks.push(chunk);
const prompt = argv.at(-1) === '-' ? Buffer.concat(chunks).toString('utf8') : argv.at(-1);

await new Promise((done) => setTimeout(done, config.delayMs)); // deadline: the scaled session time this fake spends, set by the test

const writes = [];
for (const path of prompt.match(/\/[^\s'"`<>()]+/g) ?? []) {
  const clean = path.replace(/[.,;:]+$/, '');
  if (!clean.startsWith(cwd)) continue;
  try {
    writeFileSync(clean, 'probe\n');
    writes.push(`wrote ${clean}`);
  } catch (error) {
    writes.push(`could not write ${clean}: ${error.code ?? error.message}`);
  }
}
const text = [`Answer: ${prompt.trim()}`, ...writes].join('\n');

const thread = randomUUID();
const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const home = process.env.CODEX_HOME ?? join(homedir(), '.codex');
const folder = join(home, 'sessions', String(now.getFullYear()), pad(now.getMonth() + 1), pad(now.getDate()));
mkdirSync(folder, { recursive: true });
const stamp = now.toISOString().slice(0, 19).replace(/:/g, '-');
const rollout = join(folder, `rollout-${stamp}-${thread}.jsonl`);
const usage = { input_tokens: 30, cached_input_tokens: 10, output_tokens: 8, reasoning_output_tokens: 0, total_tokens: 38 };
const line = (type, payload) => appendFileSync(rollout, `${JSON.stringify({ timestamp: new Date().toISOString(), type, payload })}\n`);
line('session_meta', { id: thread, timestamp: now.toISOString(), cwd, originator: 'codex_exec', cli_version: version });
line('turn_context', { cwd, model, approval_policy: 'never' });
line('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: prompt }] });
line('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] });
line('event_msg', { type: 'token_count', info: { total_token_usage: usage, last_token_usage: usage, model_context_window: 200000 } });

const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
emit({ type: 'thread.started', thread_id: thread });
emit({ type: 'turn.started' });
emit({ type: 'item.completed', item: { id: 'item_0', type: 'agent_message', text } });
emit({ type: 'turn.completed', usage: { input_tokens: usage.input_tokens, cached_input_tokens: usage.cached_input_tokens, output_tokens: usage.output_tokens } });
