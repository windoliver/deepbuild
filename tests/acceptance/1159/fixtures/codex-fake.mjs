import { randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const [version, ...args] = process.argv.slice(2);
const SEEN = 'RULE-SEEN';
const TASKS = [
  ['Fix the coupon test: expired coupons still apply.', [1, 1, 1]],
  ['Set up the dev environment from the README.', [1, 0, 0]],
  ['Check which Stripe key the tests use.', [1, 0, 0]],
];
const emit = (line) => process.stdout.write(`${JSON.stringify(line)}\n`);
const note = (what) => {
  try { appendFileSync(join(here, 'runs.log'), `${JSON.stringify({ at: Date.now(), what, cwd: process.cwd() })}\n`); } catch {}
};

function judged(prompt) {
  const outputs = [...prompt.matchAll(/=== Output (\S+) ===\n([\s\S]*?)(?=\n\n=== Output \S+ ===\n|\n\nAnswer with one line of JSON)/g)].map(([, label, text]) => ({ label, text }));
  if (prompt.includes('pageCount(total, size)')) return outputs.map((o) => ({ label: o.label, score: o.text.trim() === '(no change)' ? 0 : 1 }));
  const task = TASKS.find(([asked]) => prompt.includes(asked));
  let k = 0;
  return outputs.map((o) => {
    if (!o.text.includes(SEEN)) return { label: o.label, score: 0 };
    const score = task ? (task[1][k] ?? 0) : 1;
    k += 1;
    return { label: o.label, score };
  });
}

if (args.includes('--version')) {
  process.stdout.write(`codex-cli ${version}\n`);
} else if (args[0] === 'login' && args[1] === 'status') {
  process.stdout.write('Logged in using ChatGPT\n');
} else if (args[0] === 'exec') {
  let input = '';
  process.stdin.setEncoding('utf8').on('data', (d) => { input += d; }).on('end', () => {
    const text = input.includes('Answer with one line of JSON and nothing after it') ? JSON.stringify({ grades: judged(input) }) : 'ok';
    note(text === 'ok' ? 'codex' : 'judge');
    emit({ type: 'thread.started', thread_id: randomUUID() });
    emit({ type: 'turn.started' });
    emit({ type: 'item.completed', item: { id: 'item_0', type: 'agent_message', text } });
    emit({ type: 'turn.completed', usage: { input_tokens: Math.ceil(input.length / 4), cached_input_tokens: 0, output_tokens: Math.ceil(text.length / 4) } });
  });
} else {
  process.stderr.write(`codex stand-in: ${args.join(' ')} is not something DeepBuild asks of Codex here\n`);
  process.exit(2);
}
