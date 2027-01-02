import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const shell = process.env.SHELL || '/bin/sh';
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
createInterface({ input: process.stdin }).on('line', (line) => {
  const c = JSON.parse(line);
  if (c.op === 'exit') { process.exit(0); }
  const child = spawn(shell, ['-c', c.command], { cwd: c.cwd, stdio: ['pipe', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  const timer = setTimeout(() => child.kill('SIGKILL'), c.timeoutMs); // deadline: bounds one hook's run, as Codex's entry timeout does
  child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
  child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
  child.on('error', (e) => { clearTimeout(timer); out({ n: c.n, failed: String(e?.stack ?? e) }); });
  child.on('close', (code) => { clearTimeout(timer); out({ n: c.n, code, stdout, stderr }); });
  child.stdin.on('error', () => undefined);
  child.stdin.end(JSON.stringify(c.payload));
});
