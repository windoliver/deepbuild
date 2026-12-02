import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import net from 'node:net';

const [, , socket, role, tokenFile, method, params] = process.argv;
const startOf = (pid) => execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim();
const hello = role === 'mcp'
  ? { v: 1, hello: 'mcp', parent: { pid: process.ppid, start: startOf(process.ppid) }, cwd: process.cwd() }
  : { v: 1, hello: role, token: readFileSync(tokenFile, 'utf8').trim(), peer: { pid: process.pid, start: startOf(process.pid) } };
const lines = [];
const sock = net.connect(socket);
let buffer = '';
const finish = (end) => { process.stdout.write(`${JSON.stringify({ end, lines })}\n`); sock.destroy(); process.exit(0); };
// deadline: a hub that never replies ends the call as a timeout, so the agent stand-in answers its test
setTimeout(() => finish('timeout'), 30_000);
sock.on('error', (error) => finish(`error:${error.code}`));
sock.on('close', () => finish('close'));
sock.setEncoding('utf8').on('data', (chunk) => {
  buffer += chunk;
  for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
    const line = buffer.slice(0, i);
    buffer = buffer.slice(i + 1);
    let json;
    try { json = JSON.parse(line); } catch { json = { unparsed: line }; }
    lines.push(json);
    if (lines.length === 1) sock.write(`${JSON.stringify(hello)}\n`);
    if (lines.length === 2) sock.write(`${JSON.stringify({ v: 1, id: 'fix', method, params: JSON.parse(params) })}\n`);
    if (json.id === 'fix') finish('reply');
  }
});
