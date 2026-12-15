import { execFileSync } from 'node:child_process';
import net from 'node:net';

const [socket, token, mode] = process.argv.slice(2);
const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
const send = (line) => sock.write(`${JSON.stringify(line)}\n`);
const sock = net.connect(socket);
let buffer = '';
let step = 'hello';
sock.setEncoding('utf8');
sock.on('data', (chunk) => {
  buffer += chunk;
  for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
    const line = JSON.parse(buffer.slice(0, i));
    buffer = buffer.slice(i + 1);
    if (step === 'hello' && line.hello === 'deep-hub') {
      step = 'role';
      send({ v: 1, hello: 'cli', token, peer: { pid: process.pid, start } });
    } else if (step === 'role' && 'role' in line) {
      step = 'lease';
      send({ v: 1, id: 1, method: 'lease.gpu', params: { mode, what: 'process A', cwd: process.cwd() } });
    } else if (step === 'lease' && line.id === 1) {
      step = 'held';
      process.stdout.write(`${JSON.stringify(line)}\n`);
    }
  }
});
sock.on('error', () => undefined);
process.stdin.resume();
