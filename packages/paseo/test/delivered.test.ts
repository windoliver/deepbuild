import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { contribute } from '../server/plugin.ts';

type Obj = Record<string, unknown>;
const dirs: string[] = [];
afterEach(() => {
  vi.unstubAllEnvs();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function fakeHub(home: string, waited: (n: number, reply: (result: Obj) => void) => void, delivered: (asks: string[]) => void): Promise<net.Server> {
  const socket = join(home, 'hub.sock');
  mkdirSync(join(home, '.deepbuild'), { recursive: true });
  writeFileSync(join(home, '.deepbuild', 'config.json'), JSON.stringify({ hub: { address: `unix:${socket}` } }));
  let waits = 0;
  const server = net.createServer((sock) => {
    const send = (value: Obj) => { if (!sock.destroyed) sock.write(`${JSON.stringify({ v: 1, ...value })}\n`); };
    let buffer = '';
    sock.on('error', () => undefined);
    sock.setEncoding('utf8').on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const message = JSON.parse(buffer.slice(0, i)) as Obj;
        buffer = buffer.slice(i + 1);
        if (message.hello === 'mcp') send({ role: 'mcp' });
        else if ('event' in message) { send({ ack: true }); send({ exit: 0, stdout: '{}', stderr: '' }); }
        else if (message.method === 'session.wait') waited(++waits, (result) => send({ id: message.id, result }));
        else if (message.method === 'session.delivered') { delivered((message.params as { asks: string[] }).asks); send({ id: message.id, result: {} }); }
      }
    });
    send({ hello: 'hub' });
  });
  await new Promise<void>((done) => server.listen(socket, done));
  return server;
}

it('answers placed in a session are reported delivered when another answer arrives during the send (#2129)', async () => {
  const home = mkdtempSync(join(tmpdir(), 'paseo-'));
  dirs.push(home);
  vi.stubEnv('HOME', home);
  let sendDone!: () => void;
  const sending = new Promise<void>((done) => { sendDone = done; });
  const sent: string[] = [];
  const reported: string[][] = [];
  let bothReported!: () => void;
  const both = new Promise<void>((done) => { bothReported = done; });
  const server = await fakeHub(home, (n, reply) => {
    if (n === 1) reply({ text: 'Answer A', asks: ['ask:A'] });
    if (n === 2) reply({ text: 'Answer B', asks: ['ask:B'] });
    if (n === 3) sendDone();
  }, (asks) => {
    reported.push(asks);
    if (asks.includes('ask:B')) bothReported();
  });
  const hooks = new Map<string, (event: never, context: never) => unknown>();
  const stop = contribute({ addHook: (name, handler) => { hooks.set(name, handler as never); return () => undefined; } });
  const handle = {
    refresh: async () => ({ agent: { status: 'idle', pendingPermissions: [], runtimeInfo: { sessionId: 'S2129' } } }),
    send: async (text: string) => { sent.push(text); if (sent.length === 1) await sending; },
    respondToPermission: async () => undefined,
  };
  const context = { paseo: { agents: { ref: () => handle } } };
  try {
    hooks.get('agent.turn.before')!({ agent: { id: 'agent-1', provider: 'opencode', cwd: home }, turnId: 't1' } as never, context as never);
    await both;
    expect(sent).toEqual(['Answer A', 'Answer B']);
    expect(reported).toEqual([['ask:A'], ['ask:B']]);
  } finally {
    stop();
    server.close();
  }
});
