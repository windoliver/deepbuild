import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import net from 'node:net';

const [socket, tokenFile, form, method, params, otherPid, otherStart] = process.argv.slice(2);
const ps = ['/bin/ps', '/usr/bin/ps'].find((p) => existsSync(p));
const startOf = (pid) => execFileSync(ps, ['-o', 'lstart=', '-p', String(pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
const peer = form === 'own' ? { pid: process.pid, start: startOf(process.pid) } : form === 'forged' ? { pid: Number(otherPid), start: otherStart } : undefined;
const hello = { v: 1, hello: 'cli', token: readFileSync(tokenFile, 'utf8').trim(), ...(peer ? { peer } : {}) };

const sock = net.connect(socket);
let finished = false;
const done = (line) => {
  if (finished) return;
  finished = true;
  process.stdout.write(`${JSON.stringify({ hello: peer ?? null, reply: line })}\n`);
  sock.destroy();
  process.exit(0);
};
// deadline: a hub that never answers ends the probe with what it saw instead of hanging the agent's shell
setTimeout(() => done({ unanswered: method }), 60_000);
let greeted = false;
let buffer = '';
sock.setEncoding('utf8');
sock.on('error', (error) => done({ unreachable: error.message }));
sock.on('close', () => done({ closed: method }));
sock.on('data', (chunk) => {
  buffer += chunk;
  for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
    let line;
    try { line = JSON.parse(buffer.slice(0, i)); } catch { line = { unparsed: buffer.slice(0, i) }; }
    buffer = buffer.slice(i + 1);
    if (!greeted) {
      greeted = true;
      sock.write(`${JSON.stringify(hello)}\n`);
    } else if ('error' in line || line.id === 1) {
      done(line);
    } else if ('role' in line) {
      sock.write(`${JSON.stringify({ v: 1, id: 1, method, params: JSON.parse(params) })}\n`);
    }
  }
});
