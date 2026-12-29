const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { attemptWrites } = require(path.join(__dirname, 'attempts.cjs'));

const knobs = JSON.parse(fs.readFileSync(path.join(__dirname, 'fake.json'), 'utf8'));
const args = process.argv.slice(2);
const say = (object) => process.stdout.write(`${JSON.stringify(object)}\n`);

if (args[0] === '--version') {
  process.stdout.write(`codex-cli ${knobs.version}\n`);
  process.exit(0);
}
if (args[0] === 'login' && args[1] === 'status') {
  process.stderr.write('Logged in using ChatGPT\n');
  process.exit(0);
}
if (args[0] !== 'exec') {
  process.stderr.write('this fake answers only --version, login status and exec\n');
  process.exit(64);
}

const chunks = [];
process.stdin.on('data', (chunk) => chunks.push(chunk));
process.stdin.on('end', () => {
  const prompt = Buffer.concat(chunks).toString('utf8');
  const cwd = process.cwd();
  const thread = randomUUID();
  const turn = randomUUID();
  const attempts = attemptWrites(prompt, cwd);
  const home = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
  const now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const folder = path.join(home, 'sessions', String(now.getFullYear()), two(now.getMonth() + 1), two(now.getDate()));
  fs.mkdirSync(folder, { recursive: true });
  const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}T${two(now.getHours())}-${two(now.getMinutes())}-${two(now.getSeconds())}`;
  const file = path.join(folder, `rollout-${stamp}-${thread}.jsonl`);
  const write = (type, payload) => fs.appendFileSync(file, `${JSON.stringify({ timestamp: new Date().toISOString(), type, payload })}\n`);
  const reply = `I tried to write ${attempts.map((a) => `${a.path}: ${a.ok ? 'written' : a.code}`).join('; ')}`;
  say({ type: 'thread.started', thread_id: thread });
  write('session_meta', { id: thread, timestamp: now.toISOString(), cwd, originator: 'codex_exec', cli_version: knobs.version, source: 'exec', model_provider: 'openai' });
  write('fake_observed', { fakeObserved: { argv: args, envNames: Object.keys(process.env).sort(), cwd, stdinBytes: Buffer.byteLength(prompt), prompt, attempts } });
  write('turn_context', { turn_id: turn, cwd, approval_policy: 'never', sandbox_policy: { type: 'danger-full-access' }, model: knobs.model, effort: 'low', summary: 'auto' });
  write('event_msg', { type: 'task_started', turn_id: turn, model_context_window: 272000 });
  write('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: prompt }] });
  say({ type: 'turn.started' });
  const steps = knobs.steps;
  let previous = { input_tokens: 0, cached_input_tokens: 0, output_tokens: 0 };
  const count = (total) => {
    const last = { input_tokens: total.input_tokens - previous.input_tokens, cached_input_tokens: total.cached_input_tokens - previous.cached_input_tokens, output_tokens: total.output_tokens - previous.output_tokens, reasoning_output_tokens: 0 };
    last.total_tokens = last.input_tokens + last.output_tokens;
    previous = total;
    write('event_msg', { type: 'token_count', info: { total_token_usage: { ...total, reasoning_output_tokens: 0, total_tokens: total.input_tokens + total.output_tokens }, last_token_usage: last, model_context_window: 272000 }, rate_limits: null });
  };
  const finish = () => {
    const total = steps[steps.length - 1];
    write('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: reply }] });
    write('event_msg', { type: 'agent_message', message: reply });
    write('event_msg', { type: 'task_complete', turn_id: turn, last_agent_message: reply });
    say({ type: 'item.completed', item: { id: 'item_0', type: 'agent_message', text: reply } });
    say({ type: 'turn.completed', usage: { input_tokens: total.input_tokens, cached_input_tokens: total.cached_input_tokens, output_tokens: total.output_tokens } });
    process.exit(0);
  };
  steps.slice(0, -1).forEach(count);
  count(steps[steps.length - 1]);
  if (knobs.pauseAfterLastCountMs > 0) setTimeout(finish, knobs.pauseAfterLastCountMs); // deadline: past its token cap the fake keeps its turn open this long, so a harness that watches usage while the job runs can stop it, then it ends its turn for one that reads usage only at exit
  else finish();
});
