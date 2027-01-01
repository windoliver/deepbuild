import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

const [planFile, ...args] = process.argv.slice(2);
const plan = JSON.parse(readFileSync(planFile, 'utf8'));
if (args[0] === '--version') {
  console.log(`${plan.version} (Claude Code)`);
  process.exit(0);
}
if (args[0] === 'auth') {
  console.log(JSON.stringify({ loggedIn: true }));
  process.exit(0);
}

const settings = JSON.parse(readFileSync(args[args.indexOf('--settings') + 1], 'utf8'));
const sessionId = randomUUID();
const cwd = process.cwd();
writeFileSync(plan.transcript, '');
const record = (entry) => appendFileSync(plan.transcript, `${JSON.stringify({ sessionId, cwd, uuid: randomUUID(), timestamp: new Date().toISOString(), ...entry })}\n`);
const fire = (event, fields) => {
  const input = JSON.stringify({ session_id: sessionId, transcript_path: plan.transcript, cwd, hook_event_name: event, ...fields });
  for (const group of settings.hooks?.[event] ?? []) for (const hook of group.hooks ?? []) if (hook.command) spawnSync('/bin/sh', ['-c', hook.command], { cwd, input });
};
const usage = { input_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 };
const assistant = (block) => record({ type: 'assistant', message: { id: `msg_${randomUUID()}`, role: 'assistant', model: 'claude-haiku-5-5', content: [block], usage } });
const reportCost = () => {
  if (settings.statusLine?.command) spawnSync('/bin/sh', ['-c', settings.statusLine.command], { cwd, input: JSON.stringify({ session_id: sessionId, cost: { total_cost_usd: 0.01 } }) });
};

function takeTurn(prompt) {
  fire('UserPromptSubmit', { prompt });
  record({ type: 'user', message: { role: 'user', content: prompt } });
  for (const command of plan.runs) {
    const id = `toolu_${randomUUID()}`;
    const input = { command, description: command };
    assistant({ type: 'tool_use', id, name: 'Bash', input });
    fire('PreToolUse', { tool_name: 'Bash', tool_input: input, tool_use_id: id });
    const ran = spawnSync('/bin/sh', ['-c', command], { cwd, encoding: 'utf8' });
    record({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, is_error: ran.status !== 0, content: ran.stdout }] } });
    fire('PostToolUse', { tool_name: 'Bash', tool_input: input, tool_use_id: id, tool_response: { stdout: ran.stdout, stderr: ran.stderr, interrupted: false } });
  }
  assistant({ type: 'text', text: plan.lastWords });
  reportCost();
  fire('Stop', { stop_hook_active: false, last_assistant_message: plan.lastWords });
  record({ type: 'system', subtype: 'stop_hook_summary', hookCount: 1 });
  record({ type: 'system', subtype: 'turn_duration', durationMs: 1 });
  process.stdout.write('> ');
}

function endSession() {
  fire('SessionEnd', { reason: 'prompt_input_exit' });
  process.exit(0);
}

if (process.stdin.isTTY) process.stdin.setRawMode(true);
process.stdin.setEncoding('utf8');
fire('SessionStart', { source: 'startup' });
process.stdout.write('> ');
let typed = '';
let turns = 0;
process.stdin.on('data', (chunk) => {
  for (const character of chunk.replace(/\u001b\[[0-9;?]*[A-Za-z~]/g, '')) {
    if (character !== '\r') {
      typed += character;
      continue;
    }
    const line = typed.trim();
    typed = '';
    if (line === '/exit') endSession();
    else if (line && turns === 0) {
      turns += 1;
      takeTurn(line);
    }
  }
});
process.stdin.on('end', endSession);
