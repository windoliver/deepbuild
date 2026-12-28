import { readFileSync } from 'node:fs';
import net from 'node:net';

const [, , socketPath, tokenFile, method, paramsJson] = process.argv;
const token = readFileSync(tokenFile, 'utf8').trim();
const params = JSON.parse(paramsJson);
const print = (reply) => process.stdout.write(`${JSON.stringify({ pid: process.pid, ppid: process.ppid, method, reply })}\n`);

const sock = net.connect(socketPath);
let buffer = '';
let step = 0;
const bound = setTimeout(() => { print({ error: { code: 'no_reply', remediation: `no reply to ${method} within 600 s` } }); sock.destroy(); process.exit(3); }, 600_000); // deadline: bounds one call that otherwise hangs the run
sock.setEncoding('utf8');
sock.on('error', (error) => { clearTimeout(bound); print({ error: { code: 'unreachable', remediation: error.message } }); process.exit(3); });
sock.on('data', (chunk) => {
  buffer += chunk;
  for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
    const raw = buffer.slice(0, i);
    buffer = buffer.slice(i + 1);
    let line;
    try { line = JSON.parse(raw); } catch { continue; }
    if (step === 0) {
      step = 1;
      sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
    } else if (step === 1 && line.role !== undefined) {
      step = 2;
      sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
    } else if (step === 2 && line.id === 1) {
      clearTimeout(bound);
      print(line);
      sock.destroy();
      process.exit(0);
    }
  }
});
