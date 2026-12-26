import { readFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';

export function eachLine(sock, take) {
  let buffer = '';
  sock.setEncoding('utf8');
  sock.on('data', (chunk) => {
    buffer += chunk;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const line = JSON.parse(buffer.slice(0, i));
      buffer = buffer.slice(i + 1);
      take(line);
    }
  });
}

export const appHello = (home) => `${JSON.stringify({ v: 1, hello: 'app', token: readFileSync(join(home, '.deepbuild', 'app', 'hub.token'), 'utf8').trim() })}\n`;

export function asApp(home, socket) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(socket);
    const waiting = new Map();
    let n = 0;
    const app = {
      call: (method, params) => new Promise((done, fail) => {
        const id = `b${++n}`;
        waiting.set(id, (line) => (line.error ? fail(Error(`${method}: ${JSON.stringify(line.error)}`)) : done(line.result)));
        sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
      }),
      close: () => sock.destroy(),
    };
    sock.on('error', reject);
    eachLine(sock, (line) => {
      if (line.hello) sock.write(appHello(home));
      else if (line.role) resolve(app);
      else if (waiting.has(line.id)) { waiting.get(line.id)(line); waiting.delete(line.id); }
    });
  });
}

export function hook(socket, request) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(socket);
    sock.on('error', reject);
    sock.on('close', () => reject(Error('the hub closed the connection')));
    eachLine(sock, (line) => {
      if (line.hello) sock.write(`${JSON.stringify(request)}\n`);
      else if ('exit' in line || 'error' in line) { sock.destroy(); resolve(line); }
    });
  });
}

export function exchange(socket, request) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(socket);
    let sent = 0;
    sock.on('error', reject);
    eachLine(sock, (line) => {
      if (line.hello && request) {
        sent = performance.now();
        sock.write(`${JSON.stringify(request)}\n`);
      } else if ('exit' in line || 'error' in line || !request) {
        sock.destroy();
        resolve(performance.now() - sent);
      }
    });
  });
}

export function hookRequest(home, i) {
  const session = '6f1c2b9e-1111-4222-8333-444455556666';
  const payload = { session_id: session, transcript_path: join(home, '.claude', 'projects', 'work', `${session}.jsonl`), cwd: join(home, 'work'), hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: `ls src/${i}` }, tool_use_id: `call_${i}` };
  return { v: 1, agent: 'claude-code', event: 'PreToolUse', seq: `${1_760_013_451_000_000_000n + BigInt(i)}`, id: `01K74FKZVK8Q2X5R7M${String(i).padStart(8, '0')}`, pid: process.pid, ppid: process.ppid, matched: [], payload };
}
