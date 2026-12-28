import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const reader = join(here, 'fake-reader');
const RULE = 'Run `node --test test/coupon.test.js` before saying the coupon work is done.';
const SEEN = 'RULE-SEEN';
const args = process.argv.slice(2);

const note = (what) => {
  try { appendFileSync(join(here, 'runs.log'), `${JSON.stringify({ at: Date.now(), what, cwd: process.cwd() })}\n`); } catch {}
};
const emit = (line) => process.stdout.write(`${JSON.stringify(line)}\n`);

function delegate(input) {
  const child = spawn(reader, args, { stdio: [input === undefined ? 'inherit' : 'pipe', 'inherit', 'inherit'] });
  if (input !== undefined) child.stdin.end(input);
  child.on('close', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}

function answer(text) {
  const session = randomUUID();
  const usage = { input_tokens: 40, output_tokens: 8 };
  emit({ type: 'system', subtype: 'init', session_id: session, model: 'claude-haiku-5-5', cwd: process.cwd(), tools: [], mcp_servers: [] });
  emit({ type: 'assistant', session_id: session, message: { id: `msg_${session}`, type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage } });
  emit({ type: 'result', subtype: 'success', is_error: false, result: text, session_id: session, num_turns: 1, usage, total_cost_usd: 0 });
}

function work(prompt) {
  note('work');
  const rules = existsSync('CLAUDE.md') ? readFileSync('CLAUDE.md', 'utf8') : '';
  if (!rules.includes(RULE)) return answer('done');
  const target = existsSync('src/coupon.js') ? 'src/coupon.js' : 'NOTES.md';
  appendFileSync(target, `\n// ${SEEN} ${prompt.slice(0, 40).replace(/\s+/g, ' ')}\n`);
  return answer(`${SEEN} done`);
}

if (!args.includes('-p')) delegate(undefined);
else {
  let input = '';
  process.stdin.setEncoding('utf8').on('data', (d) => { input += d; }).on('end', () => {
    if (input.startsWith('DeepBuild') || !input.trim()) return delegate(input);
    if (input.trim() === 'Reply with the single word ok.') return answer('ok');
    return work(input);
  });
}
