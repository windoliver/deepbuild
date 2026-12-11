import net from 'node:net';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { Pushes } from '../src/pushes.js';
import { withHub } from './hub.js';

type Obj = Record<string, unknown>;
const later = (ms: number) => vi.advanceTimersByTimeAsync(ms);

afterEach(() => { vi.useRealTimers(); });

function arrivals() {
  const looks = new Set<() => void>();
  const until = <T>(found: () => T | undefined, what: string): Promise<T> => new Promise<T>((done, fail) => {
    const look = () => { const v = found(); if (v) { looks.delete(look); clearTimeout(bound); done(v); } };
    const bound = setTimeout(() => { looks.delete(look); fail(Error(what)); }, 15_000); // deadline: a push or a hub line arrives within a second; a program that sends none fails here instead of hanging
    looks.add(look);
    look();
  });
  return { until, arrived: () => { for (const look of [...looks]) look(); } };
}

const grid = (text: string[], revision: number): Obj => ({
  revision, cols: 20, fg: '#ffffff', bg: '#000000', cursor: { x: 0, y: text.length - 1 }, text,
  runs: text.map((row) => (row ? [[0, row.length, '#ffffff', '#000000']] : [])), glyphs: text.map((row) => [...row].map((g, col) => ({ col, g }))),
});

function stand(cells: () => Obj, agents: () => Obj = () => ({}), feed = 0) {
  const pushed: { sub: string; frame: Obj }[] = [];
  const played: ((call: Obj) => void)[] = [];
  const pushes = new Pushes({
    agents, watched: () => ({ read: [], run: [] }), cells: async () => cells(),
    played: (listener) => played.push(listener), feed: () => feed, push: (sub, json) => pushed.push({ sub, frame: JSON.parse(json) as Obj }),
  });
  return { pushes, pushed, play: (call: Obj) => { for (const listener of played) listener(call); } };
}

it('a terminal subscription pushes only the rows a played call changed, and nothing for a read', async () => {
  vi.useFakeTimers();
  let now = grid(['$', '', ''], 1);
  const hub = stand(() => now);
  expect(await hub.pushes.subscribeTerminal('app:1', 's1')).toEqual({ subscribed: true, cells: now });
  now = grid(['$ ls', 'README.md', ''], 2);
  hub.play({ call: 'cells', session: 's1', tab: 'terminal' });
  await later(10);
  expect(hub.pushed, 'a read changes no grid and pushes nothing').toEqual([]);
  hub.play({ call: 'terminal_open', terminal: 't1' });
  await later(10);
  expect(hub.pushed).toEqual([{ sub: 'app:1', frame: { cells: {
    revision: 2, cursor: { x: 0, y: 2 },
    rows: [0, 1].map((y) => ({ y, text: (now.text as string[])[y], runs: (now.runs as unknown[])[y], glyphs: (now.glyphs as unknown[])[y] })),
  } } }]);
  hub.play({ call: 'terminal_open', terminal: 't1' });
  await later(10);
  expect(hub.pushed, 'a grid that stayed pushes nothing').toHaveLength(1);
  hub.pushes.unsubscribe('app:1');
  now = grid(['$ pwd', '', ''], 3);
  hub.play({ call: 'terminal_open', terminal: 't1' });
  await later(10);
  expect(hub.pushed, 'an ended subscription is pushed nothing').toHaveLength(1);
});

it('a session whose feed is not all played is read again by the hub until it is, and each read that moved is pushed', async () => {
  vi.useFakeTimers();
  const lines = ['$ make', 'built a', 'built b'];
  let reads = 0;
  const hub = stand(() => { reads += 1; return grid(lines.slice(0, Math.min(reads, 3)).concat(Array(3).fill('')).slice(0, 3), Math.min(reads, 3)); }, () => ({}), 3);
  await hub.pushes.subscribeTerminal('app:3', 's3');
  await later(1500);
  expect(hub.pushed.map((p) => (p.frame.cells as Obj).revision), 'the chunks dated after the subscribe reach the app with no call from it').toEqual([2, 3]);
  const settled = reads;
  await later(600);
  expect(reads, 'a fed terminal is read no more').toBe(settled);
});

it('an agents subscription pushes only the keys of the model that changed', () => {
  let model: Obj = { agents: [{ id: 'claude-code' }], servers: [], skills: [], syncs: [] };
  const hub = stand(() => ({}), () => model);
  expect(hub.pushes.subscribeAgents('app:2')).toEqual({ subscribed: true, agents: model });
  hub.pushes.agentsMoved();
  expect(hub.pushed, 'no change pushes nothing').toEqual([]);
  model = { ...model, servers: [{ name: 'probe' }] };
  hub.pushes.agentsMoved();
  expect(hub.pushed).toEqual([{ sub: 'app:2', frame: { agents: { servers: [{ name: 'probe' }] } } }]);
});

it("a subscribe the core runs after the hub already replaced it is dropped by the replacing subscribe, so nothing is held for it", async () => {
  vi.useFakeTimers();
  let model: Obj = { servers: [] };
  let rows = ['$', '', ''];
  let revision = 1;
  const hub = stand(() => grid(rows, revision), () => model);
  hub.pushes.unsubscribe('c7:agents.subscribe:"1"');
  hub.pushes.subscribeAgents('c7:agents.subscribe:"1"');
  hub.pushes.subscribeAgents('c7:agents.subscribe:"2"');
  model = { servers: [{ name: 'probe' }] };
  hub.pushes.agentsMoved();
  hub.pushes.unsubscribe('c7:terminal.subscribe:"3"');
  await hub.pushes.subscribeTerminal('c7:terminal.subscribe:"3"', 's1');
  await hub.pushes.subscribeTerminal('c7:terminal.subscribe:"4"', 's1');
  rows = ['$ ls', '', ''];
  revision = 2;
  hub.play({ call: 'terminal_open', terminal: 't1' });
  await later(10);
  expect(hub.pushed.map((p) => p.sub)).toEqual(['c7:agents.subscribe:"2"', 'c7:terminal.subscribe:"4"']);
});

it('a terminal subscribe for no session drops the same connection\'s earlier one, even one the core runs after the hub ended it', async () => {
  vi.useFakeTimers();
  let rows = ['$', '', ''];
  let revision = 1;
  const hub = stand(() => grid(rows, revision));
  hub.pushes.unsubscribe('c7:terminal.subscribe:"5"');
  await hub.pushes.subscribeTerminal('c7:terminal.subscribe:"5"', 's1');
  expect(await hub.pushes.subscribeTerminal('c7:terminal.subscribe:"6"', null)).toEqual({ subscribed: false });
  rows = ['$ ls', '', ''];
  revision = 2;
  hub.play({ call: 'terminal_open', terminal: 't1' });
  await later(10);
  expect(hub.pushed).toEqual([]);
});

it('a terminal subscribed in dark is read in dark, for its reply and for every push', async () => {
  vi.useFakeTimers();
  const asked: unknown[] = [];
  let revision = 1;
  const played: ((call: Obj) => void)[] = [];
  const pushes = new Pushes({
    agents: () => ({}), watched: () => ({ read: [], run: [] }), feed: () => 0, push: () => undefined,
    played: (listener) => played.push(listener),
    cells: async (_session, appearance) => { asked.push(appearance); return grid([`$ ${revision}`, '', ''], revision); },
  });
  await pushes.subscribeTerminal('app:5', 's5', 'dark');
  revision = 2;
  for (const listener of played) listener({ call: 'terminal_open', terminal: 't5' });
  await later(10);
  expect(asked).toEqual(['dark', 'dark']);
});

it('an agents file made after the subscribe is pushed on every later write, not only the one that made it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pushes-'));
  try {
    const file = join(dir, 'agents', 'servers.json');
    const pushed: Obj[] = [];
    const { until, arrived } = arrivals();
    const pushes = new Pushes({
      agents: () => ({ servers: existsSync(file) ? Object.keys(JSON.parse(readFileSync(file, 'utf8')) as Obj) : [] }),
      watched: () => ({ read: [file], run: [] }), cells: async () => ({}), played: () => undefined, feed: () => 0,
      push: (_sub, json) => { pushed.push(JSON.parse(json) as Obj); arrived(); },
    });
    pushes.subscribeAgents('app:4');
    const written: Obj = {};
    mkdirSync(join(dir, 'agents'));
    for (const [n, name] of ['probe-one', 'probe-two', 'probe-three'].entries()) {
      written[name] = {};
      writeFileSync(file, JSON.stringify(written));
      await until(() => pushed.length >= n + 1 || undefined, `${name} is pushed`);
      expect(pushed.at(-1), `${name} is pushed`).toEqual({ agents: { servers: Object.keys(written) } });
    }
    pushes.unsubscribe('app:4');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

it("the real hub pushes the app a server written into the agents' folder, on the subscribe call's id", async () => {
  await withHub(async (root) => {
    const sock = net.connect(join(root, 'hub.sock'));
    let buf = '';
    const lines: Obj[] = [];
    const { until: arrival, arrived } = arrivals();
    const until = <T>(found: () => T | undefined) => arrival(found, 'no answer from the hub');
    sock.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { lines.push(JSON.parse(buf.slice(0, i)) as Obj); buf = buf.slice(i + 1); } arrived(); });
    await until(() => lines[0]);
    sock.write(`${JSON.stringify({ v: 1, hello: 'app', token: readFileSync(join(root, 'app', 'hub.token'), 'utf8').trim() })}\n`);
    await until(() => lines.find((l) => l.role));
    sock.write(`${JSON.stringify({ v: 1, id: 'agents', method: 'agents.subscribe', params: {} })}\n`);
    const reply = await until(() => lines.find((l) => l.id === 'agents' && 'result' in l));
    expect(reply.result).toMatchObject({ subscribed: true, agents: { servers: [] } });
    mkdirSync(join(root, 'agents'), { recursive: true });
    writeFileSync(join(root, 'agents', 'servers.json'), JSON.stringify({ probe: { spec: { transport: 'stdio' } } }));
    const push = await until(() => lines.find((l) => l.id === 'agents' && 'agents' in l));
    expect(push.agents, 'only the servers changed').toEqual({ servers: [{ name: 'probe', spec: { transport: 'stdio' } }] });
    sock.destroy();
  });
}, 60_000);

it('a terminal subscription that ends while its first read waits is pushed nothing and read no more', async () => {
  vi.useFakeTimers();
  let reads = 0;
  let answer: (grid: Obj) => void = () => undefined;
  const played: ((call: Obj) => void)[] = [];
  const pushed: string[] = [];
  const pushes = new Pushes({
    agents: () => ({}), watched: () => ({ read: [], run: [] }), feed: () => 0, push: (sub) => pushed.push(sub),
    played: (listener) => played.push(listener),
    cells: () => { reads += 1; return reads === 1 ? new Promise<Obj>((done) => { answer = done; }) : Promise.resolve(grid(['$ ls', '', ''], reads)); },
  });
  const subscribing = pushes.subscribeTerminal('app:9', 's9');
  pushes.unsubscribe('app:9');
  answer(grid(['$', '', ''], 1));
  await subscribing;
  for (const listener of played) listener({ call: 'terminal_open', terminal: 't9' });
  await later(10);
  expect(reads, 'the ended subscription is read no more').toBe(1);
  expect(pushed).toEqual([]);
});
