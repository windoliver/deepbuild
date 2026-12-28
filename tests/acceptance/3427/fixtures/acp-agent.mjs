#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const LOG = '.dh3427-agent.jsonl';
const HOLD = 'dh3427-hold';
const HOLD_MS = 45_000;

const sessions = new Map();
const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
const log = (cwd, value) => { try { appendFileSync(join(cwd, LOG), `${JSON.stringify({ at: Date.now(), ...value })}\n`); } catch { return; } };
const update = (sessionId, body) => send({ method: 'session/update', params: { sessionId, update: body } });
const textOf = (prompt) => (Array.isArray(prompt) ? prompt : []).map((block) => (block && typeof block.text === 'string' ? block.text : '')).join('');

async function prompt(sessionId, s, params) {
  s.turns += 1;
  const turn = s.turns;
  const text = textOf(params.prompt);
  s.running = turn;
  log(s.cwd, { turn, prompt: text });
  update(sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: `Turn ${turn} took: ${text}` } });
  if (text.includes(HOLD)) {
    await new Promise((done) => {
      s.wake = done;
      // deadline: a holding turn paseo never cancels ends on its own, so a run that never steers can't hang.
      setTimeout(done, HOLD_MS);
    });
  }
  const cancelled = s.cancelled.has(turn);
  if (s.running === turn) s.running = 0;
  log(s.cwd, { turn, end: cancelled ? 'cancelled' : 'end_turn' });
  if (!cancelled) update(sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: `Turn ${turn} ran to its end.` } });
  return { stopReason: cancelled ? 'cancelled' : 'end_turn' };
}

async function handle(method, params) {
  const s = params?.sessionId ? sessions.get(params.sessionId) : undefined;
  switch (method) {
    case 'initialize':
      return { protocolVersion: 1, agentCapabilities: { loadSession: false, promptCapabilities: {} }, authMethods: [], agentInfo: { name: 'dh3427-acp-agent', version: '0' } };
    case 'authenticate':
      return {};
    case 'session/new': {
      const sessionId = randomUUID();
      const made = { cwd: String(params.cwd), turns: 0, running: 0, cancelled: new Set(), wake: undefined };
      sessions.set(sessionId, made);
      log(made.cwd, { session: sessionId });
      return { sessionId };
    }
    case 'session/prompt':
      if (!s) throw Object.assign(Error(`no session ${params?.sessionId}`), { code: -32602 });
      if (s.running) {
        log(s.cwd, { refused: textOf(params.prompt), during: s.running });
        throw Object.assign(Error(`busy: turn ${s.running} is running`), { code: -32603 });
      }
      return prompt(params.sessionId, s, params);
    default:
      throw Object.assign(Error(`Method not found: ${method}`), { code: -32601 });
  }
}

function notified(method, params) {
  const s = params?.sessionId ? sessions.get(params.sessionId) : undefined;
  if (method !== 'session/cancel' || !s) return;
  log(s.cwd, { cancel: s.running });
  if (s.running) s.cancelled.add(s.running);
  s.wake?.();
}

createInterface({ input: process.stdin }).on('line', (raw) => {
  let message;
  try { message = JSON.parse(raw); } catch { return; }
  if (message.method === undefined) return;
  if (message.id === undefined) return notified(message.method, message.params ?? {});
  void handle(message.method, message.params ?? {}).then(
    (result) => send({ id: message.id, result }),
    (error) => send({ id: message.id, error: { code: error?.code ?? -32603, message: String(error?.message ?? error) } }),
  );
});
process.stdin.on('end', () => process.exit(0));
