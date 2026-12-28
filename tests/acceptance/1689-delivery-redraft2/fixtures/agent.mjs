import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
let mcp;

createInterface({ input: process.stdin }).on('line', (raw) => {
  let c;
  try { c = JSON.parse(raw); } catch { return; }
  const work = c.op === 'hook' ? hook(c) : mcpCall(c);
  work.then((a) => out({ n: c.n, ...a }), (e) => out({ n: c.n, failed: String(e?.stack ?? e) }));
});

function hook({ argv, payload, cwd }) {
  return new Promise((resolve) => {
    const child = spawn(argv[0], argv.slice(1), { cwd, env: process.env, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
    child.on('error', (error) => resolve({ code: null, signal: null, stdout, stderr: `${stderr}${error.message}` }));
    child.on('close', (code, signal) => resolve({ code, signal, stdout, stderr }));
    child.stdin.on('error', () => undefined);
    child.stdin.end(JSON.stringify(payload));
  });
}

function mcpCall({ argv, line, timeoutMs }) {
  if (!mcp) {
    const child = spawn(argv[0], argv.slice(1), { env: process.env, stdio: ['pipe', 'pipe', 'ignore'] });
    mcp = { child, wait: new Map() };
    createInterface({ input: child.stdout }).on('line', (l) => {
      let v;
      try { v = JSON.parse(l); } catch { return; }
      mcp.wait.get(v.id)?.(v);
    });
  }
  if (line.id === undefined) {
    mcp.child.stdin.write(`${JSON.stringify(line)}\n`);
    return Promise.resolve({ reply: null });
  }
  return new Promise((resolve, reject) => {
    // deadline: a deep mcp that never answers fails the call instead of holding the session open
    const timer = setTimeout(() => reject(Error(`deep mcp gave no reply to ${line.method} in ${timeoutMs} ms`)), timeoutMs);
    mcp.wait.set(line.id, (reply) => { clearTimeout(timer); resolve({ reply }); });
    mcp.child.stdin.write(`${JSON.stringify(line)}\n`);
  });
}

function stop() {
  try { mcp?.child.kill('SIGTERM'); } catch { }
  process.exit(0);
}
process.on('SIGTERM', stop);
process.stdin.on('end', stop);
