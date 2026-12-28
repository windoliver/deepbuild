import { readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import tls from 'node:tls';

const request = JSON.parse(process.argv[2]);
request.pid ??= process.pid;
request.ppid ??= process.ppid;
const root = join(homedir(), '.deepbuild');
const [file] = readdirSync(join(root, 'hubs')).filter((f) => f.endsWith('.json'));
const joined = JSON.parse(readFileSync(join(root, 'hubs', file), 'utf8'));
const keyFile = join(root, 'keys', `${joined.hub}.key`);
const [, host, port] = /^(.*):(\d+)$/.exec(joined.address);
const lines = [];
let finished = false;
const sock = tls.connect({ host, port: Number(port), key: readFileSync(keyFile, 'utf8'), cert: readFileSync(`${keyFile}.cert`, 'utf8'), rejectUnauthorized: false, minVersion: 'TLSv1.3', checkServerIdentity: () => undefined });
const done = (end) => {
  if (finished) return;
  finished = true;
  process.stdout.write(`${JSON.stringify({ pid: process.pid, ppid: process.ppid, lines, end })}\n`, () => process.exit(0));
  sock.destroy();
};
// deadline: a hook that hears nothing in 15 s reports it, as deep-hook's own bound ends its wait
setTimeout(() => done('timeout'), 15_000);
sock.on('error', (error) => done(`error:${error.code ?? error.message}`));
sock.on('close', () => done('close'));
let buffer = '';
sock.setEncoding('utf8');
sock.on('data', (chunk) => {
  buffer += chunk;
  for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
    const line = buffer.slice(0, i);
    buffer = buffer.slice(i + 1);
    lines.push(line);
    if (lines.length === 1) {
      sock.write(`${JSON.stringify({ v: 1, hello: 'hook', token: joined.token })}\n`);
      sock.write(`${JSON.stringify(request)}\n`);
      continue;
    }
    let json;
    try { json = JSON.parse(line); } catch { json = undefined; }
    if (json && ('exit' in json || 'error' in json)) done('reply');
  }
});
