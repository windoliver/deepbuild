import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const HOOK_CLIENT = fileURLToPath(new URL('../../26/fixtures/agent.mjs', import.meta.url));
const NODE = process.execPath;
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const startOf = (pid) => execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim();

function peerFor(claim) {
  if (claim.mode === 'omitted') return {};
  if (claim.mode === 'own') return { peer: { pid: process.pid, start: startOf(process.pid) } };
  if (claim.mode === 'own-pid-bogus-start') return { peer: { pid: process.pid, start: 'Thu Jan  1 00:00:00 1970' } };
  if (claim.mode === 'named') return { peer: { pid: claim.pid, start: claim.start } };
  throw Error(`unknown peer claim ${claim.mode}`);
}

function probe(socket, tokenFile, claimJson) {
  const token = readFileSync(tokenFile, 'utf8').trim();
  const hello = { v: 1, hello: 'cli', token, ...peerFor(JSON.parse(claimJson)) };
  const lines = [];
  const sock = net.connect(socket);
  let buffer = '';
  let finished = false;
  const done = (end) => {
    if (finished) return;
    finished = true;
    const { token: _held, ...shown } = hello;
    process.stdout.write(`${JSON.stringify({ pid: process.pid, ppid: process.ppid, hello: shown, answer: lines[1] ?? null, reply: lines.find((l) => l?.id === 'probe-refresh') ?? null, end })}\n`, () => process.exit(0));
    sock.destroy();
  };
  // deadline: a hub that never answers the probe turns into a reported end instead of a hang
  setTimeout(() => done('timeout'), 30_000);
  sock.on('error', (error) => done(`error:${error.code}`));
  sock.on('close', () => done('close'));
  sock.setEncoding('utf8').on('data', (chunk) => {
    buffer += chunk;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      let line;
      try { line = JSON.parse(buffer.slice(0, i)); } catch { line = { unparsed: buffer.slice(0, i) }; }
      buffer = buffer.slice(i + 1);
      lines.push(line);
      if (lines.length === 1) sock.write(`${JSON.stringify(hello)}\n`);
      else if (lines.length === 2) {
        if (line?.role) sock.write(`${JSON.stringify({ v: 1, id: 'probe-refresh', method: 'numbers.refresh', params: {} })}\n`);
        else done('hello-refused');
      } else if (line?.id === 'probe-refresh') done('reply');
    }
  });
}

const collect = (child) => new Promise((resolve) => {
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
  child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
  child.on('close', (code) => resolve({ code, stdout, stderr }));
});

async function handle(command) {
  if (command.op === 'hook') {
    const r = await collect(spawn(NODE, [HOOK_CLIENT, 'hook', command.socket, JSON.stringify(command.request)], { cwd: command.cwd, stdio: ['ignore', 'pipe', 'pipe'] }));
    try { return JSON.parse(r.stdout); } catch { return { lines: [], end: `hook client exited ${r.code}: ${r.stderr}` }; }
  }
  if (command.op === 'probe') {
    const r = await collect(spawn(NODE, [SELF, 'probe', command.socket, command.tokenFile, JSON.stringify(command.claim)], { cwd: command.cwd, stdio: ['ignore', 'pipe', 'pipe'] }));
    try { return JSON.parse(r.stdout); } catch { return { failed: `probe exited ${r.code}: ${r.stdout} ${r.stderr}` }; }
  }
  throw Error(`unknown op ${command.op}`);
}

if (process.argv[2] === 'probe') probe(process.argv[3], process.argv[4], process.argv[5]);
else {
  createInterface({ input: process.stdin }).on('line', (line) => {
    const command = JSON.parse(line);
    handle(command).then((answer) => out({ n: command.n, ...answer }), (error) => out({ n: command.n, failed: String(error?.stack ?? error) }));
  });
}
