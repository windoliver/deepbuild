import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const HOOK = fileURLToPath(new URL('../../1337/fixtures/hook.mjs', import.meta.url));
const CLIENT = fileURLToPath(new URL('../../16/fixtures/client.mjs', import.meta.url));
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
let mcp;

createInterface({ input: process.stdin }).on('line', (line) => {
  const command = JSON.parse(line);
  handle(command).then((answer) => out({ n: command.n, ...answer }), (error) => out({ n: command.n, failed: String(error?.stack ?? error) }));
});

async function handle(command) {
  if (command.op === 'hook') return hook(command);
  if (command.op === 'mcp-open') return mcpOpen(command);
  if (command.op === 'mcp') return mcpCall(command);
  if (command.op === 'exit') {
    mcp?.child.kill();
    setTimeout(() => process.exit(0), 20);
    return {};
  }
  throw Error(`unknown op ${command.op}`);
}

function hook({ address, request, token, cwd }) {
  const child = spawn(process.execPath, [HOOK, address, JSON.stringify(request), ...(token ? [token] : [])], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
    child.on('close', (code) => (code === 0 ? resolve(JSON.parse(stdout)) : reject(Error(`hook.mjs exited ${code}: ${stderr}`))));
  });
}

function mcpOpen({ address, cwd }) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLIENT, 'mcp', address], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    mcp = { child, lines: [], wakers: new Set() };
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
    child.stdin.on('error', () => undefined);
    createInterface({ input: child.stdout }).on('line', (line) => {
      mcp.lines.push(line);
      for (const wake of [...mcp.wakers]) wake();
    });
    child.on('close', (code) => {
      for (const wake of [...mcp.wakers]) wake();
      if (mcp.lines.length < 2) reject(Error(`mcp client exited ${code} after ${mcp.lines.length} lines: ${stderr}`));
    });
    const check = () => {
      if (mcp.lines.length >= 2) {
        mcp.wakers.delete(check);
        resolve({ lines: mcp.lines.slice(0, 2) });
      }
    };
    mcp.wakers.add(check);
    check();
  });
}

function mcpCall({ line, timeoutMs }) {
  if (!mcp) return Promise.reject(Error('no deep mcp open'));
  return new Promise((resolve, reject) => {
    const from = mcp.lines.length;
    const timer = setTimeout(() => { finish(); reject(Error(`no reply to ${line.id} in ${timeoutMs} ms`)); }, timeoutMs);
    const finish = () => { clearTimeout(timer); mcp.wakers.delete(check); };
    const check = () => {
      for (let i = from; i < mcp.lines.length; i++) {
        let json;
        try { json = JSON.parse(mcp.lines[i]); } catch { continue; }
        if (json.id === line.id && ('result' in json || 'error' in json)) { finish(); resolve({ line: json }); return; }
      }
      if (mcp.child.exitCode !== null) { finish(); reject(Error('the deep mcp connection closed')); }
    };
    mcp.wakers.add(check);
    mcp.child.stdin.write(`${JSON.stringify(line)}\n`);
    check();
  });
}
