import { spawn } from 'node:child_process';
import net from 'node:net';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const NODE = process.execPath;
const print = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);

function talk(socket, first, onLine, give) {
  const lines = [];
  const sock = net.connect(socket);
  let buffer = '';
  let finished = false;
  const done = (end) => {
    if (finished) return;
    finished = true;
    process.stdout.write(`${JSON.stringify({ lines, end, pid: process.pid, ppid: process.ppid, ...give(lines) })}\n`, () => process.exit(0));
    sock.destroy();
  };
  // deadline: a hub that never answers turns into a reported end, not a hung test
  setTimeout(() => done('timeout'), 120_000);
  sock.on('error', (error) => done(`error:${error.code}`));
  sock.on('close', () => done('close'));
  sock.setEncoding('utf8').on('data', (chunk) => {
    buffer += chunk;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const line = buffer.slice(0, i);
      buffer = buffer.slice(i + 1);
      lines.push(line);
      if (lines.length === 1) sock.write(`${JSON.stringify(first)}\n`);
      else onLine(line, sock, done);
    }
  });
}

const parseLine = (raw) => { try { return JSON.parse(raw); } catch { return undefined; } };

if (process.argv[2] === 'hook') {
  const [, , , socket, json] = process.argv;
  const request = { ...JSON.parse(json), pid: process.pid, ppid: process.ppid };
  talk(socket, request, (line, _sock, done) => { if (/"(exit|error)"/.test(line)) done('reply'); }, () => ({}));
} else if (process.argv[2] === 'call') {
  const [, , , socket, token, method, params] = process.argv;
  const id = `s3915b#${method}`;
  talk(socket, { v: 1, hello: 'cli', token }, (line, sock, done) => {
    const reply = parseLine(line);
    if (reply?.role === 'cli') sock.write(`${JSON.stringify({ v: 1, id, method, params: JSON.parse(params) })}\n`);
    else if (reply?.id === id || reply?.id === null) done('reply');
  }, (lines) => ({ hello: parseLine(lines[1] ?? '') ?? null, reply: lines.map(parseLine).find((l) => l?.id === id || (l && l.id === null)) ?? null }));
} else {
  const collect = (child) => new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
  const childOf = async (args, cwd) => {
    const r = await collect(spawn(NODE, [SELF, ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }));
    return parseLine(r.stdout.trim().split('\n').at(-1) ?? '') ?? { lines: [], end: `client exited ${r.code}: ${r.stderr}` };
  };
  createInterface({ input: process.stdin }).on('line', (line) => {
    const command = JSON.parse(line);
    const work = command.op === 'hook'
      ? childOf(['hook', command.socket, JSON.stringify(command.request)], command.cwd)
      : command.op === 'call'
        ? childOf(['call', command.socket, command.token, command.method, JSON.stringify(command.params)], command.cwd)
        : Promise.reject(Error(`unknown op ${command.op}`));
    work.then((answer) => print({ n: command.n, ...answer }), (error) => print({ n: command.n, failed: String(error?.stack ?? error) }));
  });
}
