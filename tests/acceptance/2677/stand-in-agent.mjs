import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const { session, transcript, cwd, servers, hooks, waiter } = JSON.parse(process.argv[2]);
const children = [];
const leave = (code) => { for (const child of children) child.kill('SIGKILL'); process.exit(code); };
process.stdin.on('end', () => leave(0)).resume();
process.on('SIGTERM', () => leave(0));

const bounded = (promise, what) => {
  let timer;
  const late = new Promise((_, fail) => { timer = setTimeout(() => fail(Error(`${what}: nothing within 120 s`)), 120_000); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
};
const asHook = (command) => spawn('/bin/sh', ['-c', /^exec\s/.test(command) ? command : `exec ${command}`], { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
const payload = (event, extra = {}) => JSON.stringify({ session_id: session, transcript_path: transcript, cwd, hook_event_name: event, permission_mode: 'default', ...extra });

async function openServer(name, { command, args }) {
  const child = spawn(command, args ?? [], { cwd, stdio: ['pipe', 'pipe', 'ignore'] });
  children.push(child);
  const waiting = new Map();
  let n = 0;
  createInterface({ input: child.stdout }).on('line', (text) => {
    let reply;
    try { reply = JSON.parse(text); } catch { return; }
    waiting.get(reply.id)?.(reply);
    waiting.delete(reply.id);
  });
  const ask = (method, params) => bounded(new Promise((done) => {
    const id = ++n;
    waiting.set(id, done);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) })}\n`);
  }), `${name}: ${method}`);
  const init = await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '0' } });
  if (!init.result) throw Error(`${name} refused initialize: ${JSON.stringify(init)}`);
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  const listed = await ask('tools/list');
  if (!Array.isArray(listed.result?.tools) || !listed.result.tools.length) throw Error(`${name} listed no tools: ${JSON.stringify(listed)}`);
  return child.pid;
}

async function fire(event, extra) {
  const child = asHook(hooks[event]);
  let out = '';
  child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
  child.stderr.setEncoding('utf8').on('data', (d) => { out += d; });
  child.stdin.end(payload(event, extra));
  const code = await bounded(new Promise((done) => child.on('close', done)), event);
  if (code !== 0) throw Error(`${event} exited ${code}: ${out}`);
}

try {
  writeFileSync(transcript, `${JSON.stringify({ type: 'user', sessionId: session, cwd, message: { role: 'user', content: 'what does the deploy say?' } })}\n`);
  const ready = {};
  for (const [name, entry] of Object.entries(servers)) ready[name] = await openServer(name, entry);
  await fire('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
  await fire('UserPromptSubmit', { prompt: 'what does the deploy say?' });
  const stop = { stop_hook_active: false, last_assistant_message: 'The deploy is green.' };
  await fire('Stop', stop);
  const waiting = asHook(waiter);
  children.push(waiting);
  waiting.stdin.end(payload('Stop', stop));
  ready.waiter = waiting.pid;
  await new Promise((done) => setTimeout(done, 500));
  if (waiting.exitCode !== null) throw Error(`the waiter exited ${waiting.exitCode} instead of waiting`);
  console.log(JSON.stringify({ ready }));
} catch (error) {
  process.stderr.write(`${error?.stack ?? error}\n`);
  leave(1);
}
