import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import net from 'node:net';

const [socket, tokenFile] = process.argv.slice(2);
const clock = () => performance.timeOrigin + performance.now();
const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
const sock = net.connect(socket);
const trips = [];
let buffer = '';
let stage = 'greeting';
let id = 0;
let sent = 0;

const say = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);
function ping() {
  sent = clock();
  sock.write(`${JSON.stringify({ v: 1, id: `probe-${++id}`, method: 'loop.probe', params: {} })}\n`);
}

sock.setEncoding('utf8').on('data', (data) => {
  buffer += data;
  for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
    const text = buffer.slice(0, i);
    buffer = buffer.slice(i + 1);
    let line;
    try { line = JSON.parse(text); } catch { continue; }
    if (stage === 'greeting') {
      stage = 'hello';
      sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: readFileSync(tokenFile, 'utf8').trim(), peer: { pid: process.pid, start } })}\n`);
    } else if (stage === 'hello') {
      if (line.role === undefined) { say({ refused: line }); process.exit(1); }
      stage = 'probing';
      say({ ready: true, role: line.role });
      ping();
    } else if (line.id === `probe-${id}`) {
      trips.push([sent, clock()]);
      setTimeout(ping, 1);
    }
  }
});
sock.on('error', (error) => { say({ error: error.message }); process.exit(1); });
sock.on('close', () => process.exit(0));
setInterval(() => { if (trips.length) say({ trips: trips.splice(0) }); }, 100);
