import { appendFileSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';

const [path, control, seen] = process.argv.slice(2);
if (!path || !control || !seen) {
  process.stderr.write('usage: stand-in-hub.mjs <socket> <form file> <seen file>\n');
  process.exit(2);
}

const VOLATILE = new Set(['seq', 'id', 'pid', 'ppid']);
const echoOf = (request) => JSON.stringify(Object.fromEntries(Object.entries(request).filter(([key]) => !VOLATILE.has(key))));
const escaped = (text) => JSON.stringify(text)
  .replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
  .replaceAll('/', '\\/');
const ack = (request) => JSON.stringify({ v: 1, ack: request.id, hold_until_ms: null });

const FORMS = {
  'deny-json': (request, echo) => [
    ack(request),
    JSON.stringify({
      v: 1,
      exit: 0,
      stdout: JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: Array.isArray(request.matched) && request.matched.length > 0 ? 'deny' : 'allow',
          permissionDecisionReason: `stand-in hub: ${echo}`,
        },
      }),
      stderr: '',
    }),
  ],
  'held-exit-2': (request, echo) => [
    JSON.stringify({ v: 1, ack: request.id, hold_until_ms: Date.now() + 5_000 }),
    JSON.stringify({ v: 1, exit: 2, stdout: '', stderr: `stand-in hub holds this: ${echo}\n` }),
  ],
  'reordered-unicode': (request, echo) => [
    JSON.stringify({ hold_until_ms: null, ack: request.id, v: 1 }),
    JSON.stringify({ stderr: `stand-in hub: ${echo}`, stdout: 'stand-in hub: é ü \u{1F600} \t "quoted" \\ / done\n', exit: 0, v: 1 }),
  ],
  'escaped-255': (request, echo) => [
    ack(request),
    `{"v":1,"exit":255,"stdout":${escaped(`stand-in hub: é \u{1F600} / ${echo}`)},"stderr":""}`,
  ],
  'empty-1': (request) => [
    ack(request),
    JSON.stringify({ v: 1, exit: 1, stdout: '', stderr: '' }),
  ],
};

rmSync(path, { force: true });
const server = net.createServer((sock) => {
  sock.on('error', () => undefined);
  sock.write(`${JSON.stringify({ v: 1, hello: 'deep-hub', start: 'stand-in', features: [] })}\n`);
  let buffer = '';
  let answered = false;
  sock.setEncoding('utf8');
  sock.on('data', (chunk) => {
    if (answered) return;
    buffer += chunk;
    const at = buffer.indexOf('\n');
    if (at < 0) return;
    answered = true;
    let request;
    try {
      request = JSON.parse(buffer.slice(0, at));
    } catch {
      sock.end();
      return;
    }
    appendFileSync(seen, `${String(request.id)}\n`);
    const form = FORMS[readFileSync(control, 'utf8').trim()];
    if (!form) {
      sock.end();
      return;
    }
    const [ackLine, replyLine] = form(request, echoOf(request));
    sock.write(`${ackLine}\n`);
    sock.write(`${replyLine}\n`);
  });
});
server.listen(path, () => process.stdout.write('ready\n'));
process.on('SIGTERM', () => {
  server.close();
  process.exit(0);
});
