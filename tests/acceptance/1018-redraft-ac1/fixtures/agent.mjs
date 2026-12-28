import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const LIMIT = 600_000;
const [, , DEEP_HOOK] = process.argv;
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const running = new Set();

function end(n, file, args, cwd, input) {
  const child = spawn(file, args, { cwd, env: process.env, stdio: ['pipe', 'pipe', 'pipe'] });
  running.add(child);
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
  child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
  const timer = setTimeout(() => { stderr += `\nstopped at ${LIMIT} ms`; child.kill('SIGKILL'); }, LIMIT); // deadline: a child that never ends is stopped, so its answer comes
  const done = (code, extra = '') => {
    clearTimeout(timer);
    running.delete(child);
    out({ n, code, stdout, stderr: stderr + extra });
  };
  child.on('error', (error) => done(null, error.message));
  child.on('close', (code) => done(code));
  child.stdin.on('error', () => undefined);
  child.stdin.end(input ?? '');
}

createInterface({ input: process.stdin }).on('line', (raw) => {
  let c;
  try { c = JSON.parse(raw); } catch { return; }
  if (c.op === 'hook') end(c.n, DEEP_HOOK, c.args, c.cwd, c.input);
  else if (c.op === 'bash') end(c.n, '/bin/sh', ['-c', c.command], c.cwd, '');
});
const stop = () => {
  for (const child of running) child.kill('SIGKILL');
  process.exit(0);
};
process.on('SIGTERM', stop);
process.stdin.on('end', stop);
