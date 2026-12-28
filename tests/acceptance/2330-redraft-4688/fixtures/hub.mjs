import { appendFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join, resolve } from 'node:path';
import { isMainThread } from 'node:worker_threads';

const events = process.env.T2330_EVENTS;
const mode = process.env.T2330_MODE;
const args = process.argv.slice(2);
const ANSWER_AFTER_MS = 30;
const EXIT_AFTER_STOP_MS = 200;
const LIVES_MS = 60_000;

if (events && mode && isMainThread && args[0] === 'hub' && args[1] === 'run' && args[2] === '--root' && args[3]) {
  const now = () => performance.timeOrigin + performance.now();
  const root = resolve(args[3]);
  const socket = join(root, 'hub.sock');
  const note = (event, more = {}) => appendFileSync(events, `${JSON.stringify({ event, pid: process.pid, t: now(), ...more })}\n`);
  const observers = new Set();
  let answered = false;
  let server;
  const send = (conn, o) => conn.write(`${JSON.stringify({ v: 1, ...o })}\n`);
  const exit = () => {
    server?.close();
    rmSync(socket, { force: true });
    note('exit');
    process.exit(0);
  };
  const stopAsked = (conn, id) => {
    send(conn, { id, result: {} });
    note('stop-asked');
    if (mode === 'held') {
      conn.end();
      for (const o of observers) send(o, { event: 'stop-asked' });
      return;
    }
    // deadline: the stand-in hub exits a set time after its hub.stop reply, as the criterion's hub does
    setTimeout(exit, EXIT_AFTER_STOP_MS);
  };
  const serve = (conn) => {
    conn.setEncoding('utf8');
    conn.on('error', () => undefined);
    if (!answered) {
      answered = true;
      note('answer');
    }
    send(conn, { hello: 'deep-hub', start: `stand-in-${process.pid}`, features: ['hub.restart'] });
    let buffer = '';
    conn.on('data', (chunk) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const message = JSON.parse(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (message.hello === 'observer') observers.add(conn);
        else if (message.hello === 'cli') send(conn, { hello: 'cli' });
        else if (message.method === 'hub.health') send(conn, { id: message.id, result: { pid: process.pid } });
        else if (message.method === 'hub.stop') stopAsked(conn, message.id);
        else if (message.method === 'test.exit') exit();
      }
    });
  };
  writeFileSync(join(root, 'control.token'), 'stand-in\n', { mode: 0o600 });
  note('start');
  if (mode === 'never') {
    // deadline: a hub that never answers lives past the start's 15 s wait, then ends by itself
    setTimeout(() => process.exit(0), LIVES_MS);
  } else {
    // deadline: the stand-in hub's socket answers 30 ms after its start, as the criterion states
    setTimeout(() => {
      server = net.createServer(serve);
      server.listen(socket, () => note('listening'));
    }, ANSWER_AFTER_MS);
  }
  await new Promise(() => undefined);
}
