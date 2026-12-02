import { spawn } from 'node:child_process';
import net from 'node:net';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const [, , mode, socket, given] = process.argv;
const say = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);

if (mode === 'hook') {
  const request = { ...JSON.parse(given), pid: process.pid, ppid: process.ppid };
  const lines = [];
  const sock = net.connect(socket);
  let finished = false;
  const done = (end) => {
    if (finished) return;
    finished = true;
    sock.destroy();
    process.stdout.write(`${JSON.stringify({ lines, end })}\n`, () => process.exit(0));
  };
  sock.on('error', (error) => done(`error:${error.code}`));
  sock.on('close', () => done('close'));
  createInterface({ input: sock }).on('line', (line) => {
    lines.push(line);
    if (lines.length === 1) sock.write(`${JSON.stringify(request)}\n`);
    else if (/"(exit|error)"/.test(line)) done('reply');
  });
} else if (mode === 'line') {
  const sock = net.connect(socket);
  sock.on('error', () => process.exit(3));
  sock.on('close', () => process.exit(0));
  let greeted = false;
  createInterface({ input: sock }).on('line', (text) => {
    if (!greeted) {
      greeted = true;
      sock.write(`${JSON.stringify({ v: 1, hello: 'mcp', cwd: process.cwd() })}\n`);
      return;
    }
    let line;
    try { line = JSON.parse(text); } catch { line = { unread: text.slice(0, 400) }; }
    if (Array.isArray(line?.result?.tools)) line = { ...line, result: { tools: line.result.tools.length } };
    say({ from: 'line', line });
  });
  createInterface({ input: process.stdin }).on('line', (text) => sock.write(`${text}\n`)).on('close', () => process.exit(0));
} else {
  let line;
  const collect = (child) => new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (text) => { stdout += text; });
    child.stderr.setEncoding('utf8').on('data', (text) => { stderr = (stderr + text).slice(-2000); });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
  const run = async (command) => {
    if (command.op === 'hook') {
      const ran = await collect(spawn(process.execPath, [SELF, 'hook', command.socket, JSON.stringify(command.request)], { cwd: command.cwd, stdio: ['ignore', 'pipe', 'pipe'] }));
      try { return JSON.parse(ran.stdout); } catch { return { lines: [], end: `the hook client exited ${ran.code}: ${ran.stderr}` }; }
    }
    if (command.op === 'line') {
      line = spawn(process.execPath, [SELF, 'line', command.socket], { cwd: command.cwd, stdio: ['pipe', 'inherit', 'inherit'] });
      return { pid: line.pid };
    }
    if (command.op === 'send') {
      line.stdin.write(`${JSON.stringify(command.line)}\n`);
      return {};
    }
    throw Error(`unknown op ${command.op}`);
  };
  createInterface({ input: process.stdin }).on('line', (text) => {
    const command = JSON.parse(text);
    run(command).then((answer) => say({ from: 'agent', n: command.n, ...answer }), (error) => say({ from: 'agent', n: command.n, failed: String(error?.message ?? error) }));
  });
  process.stdin.on('end', () => {
    line?.kill();
    process.exit(0);
  });
}
