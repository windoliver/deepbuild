#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const [, , DEEP_HOOK, NODE, CLI] = process.argv;
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const running = new Set();
const children = new Map();
let mcp;

function startMcp(cwd, n) {
  const child = spawn(NODE, [CLI, 'mcp'], { cwd, env: process.env, stdio: ['pipe', 'pipe', 'pipe'] });
  running.add(child);
  mcp = { child, lines: [], wakers: new Set(), stderr: '' };
  child.stderr.setEncoding('utf8').on('data', (d) => { mcp.stderr = (mcp.stderr + d).slice(-4000); });
  createInterface({ input: child.stdout }).on('line', (l) => { mcp.lines.push(l); for (const w of [...mcp.wakers]) w(); });
  child.on('close', () => { running.delete(child); for (const w of [...mcp.wakers]) w(); });
  child.stdin.on('error', () => undefined);
  if (child.pid) out({ n, pid: child.pid });
}

function mcpLine(c) {
  if (!mcp) startMcp(c.cwd, c.n);
  const line = c.mcp;
  if (line.id === undefined) {
    mcp.child.stdin.write(`${JSON.stringify(line)}\n`);
    out({ n: c.n, reply: null });
    return;
  }
  const from = mcp.lines.length;
  const finish = () => { clearTimeout(timer); mcp.wakers.delete(check); };
  // deadline: a deep mcp that never replies fails the line instead of hanging the session
  const timer = setTimeout(() => { finish(); out({ n: c.n, failed: `deep mcp gave no reply to ${line.id} in ${c.timeoutMs} ms: ${mcp.stderr}` }); }, c.timeoutMs ?? 120_000);
  const check = () => {
    for (let i = from; i < mcp.lines.length; i++) {
      let json;
      try { json = JSON.parse(mcp.lines[i]); } catch { continue; }
      if (json.id === line.id && ('result' in json || 'error' in json)) { finish(); out({ n: c.n, reply: json }); return; }
    }
    if (mcp.child.exitCode !== null) { finish(); out({ n: c.n, failed: `deep mcp exited ${mcp.child.exitCode}: ${mcp.stderr}` }); }
  };
  mcp.wakers.add(check);
  mcp.child.stdin.write(`${JSON.stringify(line)}\n`);
  check();
}

function startChild(c) {
  const child = spawn(NODE, [fileURLToPath(import.meta.url), DEEP_HOOK, NODE, CLI], { cwd: process.cwd(), env: { ...process.env, ...(c.env ?? {}) }, stdio: ['pipe', 'pipe', 'ignore'] });
  running.add(child);
  children.set(c.child, child);
  child.stdin.on('error', () => undefined);
  createInterface({ input: child.stdout }).on('line', (l) => process.stdout.write(`${l}\n`));
  child.on('close', () => running.delete(child));
  out({ n: c.n, pid: child.pid });
  out({ n: c.n, code: 0, signal: null, stdout: '', stderr: '', ms: 0, timedOut: false, ended: Date.now(), pid: child.pid });
}

createInterface({ input: process.stdin }).on('line', (raw) => {
  let c;
  try { c = JSON.parse(raw); } catch { return; }
  if (c.via !== undefined) {
    const child = children.get(c.via);
    const { via: _via, ...rest } = c;
    if (child) child.stdin.write(`${JSON.stringify(rest)}\n`);
    else out({ n: c.n, failed: `no child ${c.via}`, code: null, signal: null, stdout: '', stderr: `no child ${c.via}`, ms: 0, timedOut: false, ended: Date.now() });
    return;
  }
  if (c.child !== undefined) return startChild(c);
  if (c.mcp) return mcpLine(c);
  const t0 = performance.now();
  const child = spawn(DEEP_HOOK, c.args, { cwd: c.cwd, env: { ...process.env, ...(c.env ?? {}) }, stdio: ['pipe', 'pipe', 'pipe'] });
  running.add(child);
  let stdout = '';
  let stderr = '';
  let timedOut = false;
  child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
  child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
  // deadline: a deep-hook run that never ends is stopped at its timeout, so the test gets an answer
  const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, c.timeoutMs ?? 60_000);
  const done = (code, signal, extra = '') => {
    clearTimeout(timer);
    running.delete(child);
    out({ n: c.n, code, signal, stdout, stderr: stderr + extra, ms: performance.now() - t0, timedOut, ended: Date.now() });
  };
  child.on('error', (error) => done(null, null, error.message));
  child.on('close', (code, signal) => done(code, signal));
  if (child.pid) out({ n: c.n, pid: child.pid });
  child.stdin.on('error', () => undefined);
  child.stdin.end(c.input ?? '');
});
const stop = () => {
  for (const child of running) try { child.kill('SIGKILL'); } catch { continue; }
  process.exit(0);
};
process.on('SIGTERM', stop);
process.stdin.on('end', stop);
