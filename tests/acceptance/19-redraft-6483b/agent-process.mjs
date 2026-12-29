import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const [, , DEEP_HOOK] = process.argv;
const answer = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const running = new Set();

createInterface({ input: process.stdin }).on('line', (raw) => {
  let c;
  try { c = JSON.parse(raw); } catch { return; }
  const began = performance.now();
  const child = spawn(DEEP_HOOK, c.args, { cwd: c.cwd, env: { ...process.env, ...c.env }, stdio: ['pipe', 'pipe', 'pipe'] });
  running.add(child);
  let stdout = '';
  let stderr = '';
  let timedOut = false;
  child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
  child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
  // deadline: a hook run that never ends is killed at its bound and answered as timed out
  const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, c.timeoutMs);
  const done = (code, signal, extra = '') => {
    clearTimeout(timer);
    running.delete(child);
    answer({ n: c.n, code, signal, stdout, stderr: stderr + extra, ms: performance.now() - began, endedAt: Date.now(), timedOut });
  };
  child.on('error', (error) => done(null, null, error.message));
  child.on('close', (code, signal) => done(code, signal));
  if (child.pid) answer({ n: c.n, pid: child.pid });
  child.stdin.on('error', () => undefined);
  child.stdin.end(c.input ?? '');
});
const stopAll = () => {
  for (const child of running) child.kill('SIGKILL');
  process.exit(0);
};
process.on('SIGTERM', stopAll);
process.stdin.on('end', stopAll);
