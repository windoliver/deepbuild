import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const hookBinary = process.argv[2];
const live = new Set();
const say = (line) => process.stdout.write(`${JSON.stringify(line)}\n`);

function start(n, argv, cwd, input, env) {
  let child;
  try {
    child = spawn(argv[0], argv.slice(1), { cwd, env: { ...process.env, ...(env ?? {}) }, stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (error) {
    say({ n, pid: null, code: null, signal: null, stdout: '', stderr: String(error), failed: String(error) });
    return;
  }
  live.add(child);
  let stdout = '';
  let stderr = '';
  let told = false;
  const tell = (line) => {
    if (told) return;
    told = true;
    live.delete(child);
    say(line);
  };
  child.stdout.setEncoding('utf8').on('data', (d) => { stdout += d; });
  child.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
  child.on('error', (error) => tell({ n, pid: child.pid ?? null, code: null, signal: null, stdout, stderr: `${stderr}${error.message}`, failed: error.message }));
  child.on('close', (code, signal) => tell({ n, pid: child.pid, code, signal, stdout, stderr }));
  child.stdin.on('error', () => undefined);
  child.stdin.end(input ?? '');
}

function stop() {
  for (const child of live) {
    try { child.kill('SIGTERM'); } catch { live.delete(child); }
  }
  process.exit(0);
}
process.on('SIGTERM', stop);
process.stdin.on('end', stop);

createInterface({ input: process.stdin }).on('line', (text) => {
  let command;
  try { command = JSON.parse(text); } catch { return; }
  if (command.op === 'hook') start(command.n, [hookBinary, 'claude-code', command.event], command.cwd, JSON.stringify(command.payload));
  else if (command.op === 'run') start(command.n, command.argv, command.cwd, '', command.env);
  else say({ n: command.n, failed: `no op ${String(command.op)}` });
});
say({ ready: true, pid: process.pid });
