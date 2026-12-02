import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const HOOK = fileURLToPath(new URL('./hook.mjs', import.meta.url));
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
let mcp;
let ids = 0;

createInterface({ input: process.stdin }).on('line', (line) => {
  const command = JSON.parse(line);
  handle(command).then((answer) => out({ n: command.n, ...answer }), (error) => out({ n: command.n, failed: String(error?.stack ?? error) }));
});

async function handle(command) {
  if (command.op === 'hook') return hook(command);
  if (command.op === 'tool') return tool(command);
  if (command.op === 'exit') {
    mcp?.child.kill();
    // deadline: lets the answer to exit reach the test before this process ends
    setTimeout(() => process.exit(0), 20);
    return {};
  }
  throw Error(`unknown op ${command.op}`);
}

function hook({ request, cwd }) {
  const child = spawn(process.execPath, [HOOK, JSON.stringify(request)], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
    child.on('close', (code) => (code === 0 ? resolve(JSON.parse(stdout)) : reject(Error(`hook.mjs exited ${code}: ${stderr}`))));
  });
}

function openMcp(cli, cwd) {
  const child = spawn(process.execPath, [cli, 'mcp'], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
  const opened = { child, lines: [], wakers: new Set(), stderr: '' };
  child.stderr.setEncoding('utf8').on('data', (d) => (opened.stderr += d));
  child.stdin.on('error', () => undefined);
  createInterface({ input: child.stdout }).on('line', (line) => {
    opened.lines.push(line);
    for (const wake of [...opened.wakers]) wake();
  });
  child.on('close', () => { for (const wake of [...opened.wakers]) wake(); });
  return opened;
}

function rpc(method, params, timeoutMs) {
  const id = ++ids;
  return new Promise((resolve) => {
    const from = mcp.lines.length;
    const finish = (value) => { clearTimeout(timer); mcp.wakers.delete(check); resolve(value); };
    // deadline: a deep mcp that never answers is reported as silent, not waited on for ever
    const timer = setTimeout(() => finish({ silent: `no reply to ${method} in ${timeoutMs} ms; stderr: ${mcp.stderr.slice(0, 2000)}` }), timeoutMs);
    const check = () => {
      for (let i = from; i < mcp.lines.length; i++) {
        let json;
        try { json = JSON.parse(mcp.lines[i]); } catch { continue; }
        if (json.id === id && ('result' in json || 'error' in json)) return finish({ reply: json });
      }
      if (mcp.child.exitCode !== null) finish({ silent: `deep mcp exited ${mcp.child.exitCode}; stderr: ${mcp.stderr.slice(0, 2000)}` });
    };
    mcp.wakers.add(check);
    mcp.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    check();
  });
}

async function tool({ cli, cwd, name, arguments: args, timeoutMs = 60_000 }) {
  if (!mcp || mcp.child.exitCode !== null) {
    mcp = openMcp(cli, cwd);
    const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-3396', version: '0' } }, timeoutMs);
    if (!init.reply?.result) return { initialize: init };
    mcp.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} })}\n`);
  }
  return rpc('tools/call', { name, arguments: args }, timeoutMs);
}
