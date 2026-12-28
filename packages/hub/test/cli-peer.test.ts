import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { CLI, NODE, allEvents, cleanup, deep, gateProbe, shown, startHub, waitFor, world, type Line, type World } from '../../../tests/acceptance/19/authority/helpers.ts';
import { client, withHub } from './hub.ts';

afterEach(cleanup, 60_000);

const PROBE = `import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import net from 'node:net';
const [socket, tokenFile, peer, method, params] = process.argv.slice(2);
const own = { pid: process.pid, start: execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim() };
const named = peer === 'own' ? { peer: own } : peer === 'forged' ? { peer: { pid: 1, start: 'Thu Jan  1 00:00:00 1970' } } : {};
const sock = net.connect(socket);
const done = (line) => { process.stdout.write(JSON.stringify(line)); sock.destroy(); process.exit(0); };
setTimeout(() => done({ unanswered: method }), 60_000);
let buffer = '';
sock.setEncoding('utf8').on('data', (chunk) => {
  buffer += chunk;
  for (let i; (i = buffer.indexOf('\\n')) >= 0; buffer = buffer.slice(i + 1)) {
    const line = JSON.parse(buffer.slice(0, i));
    if ('role' in line) sock.write(JSON.stringify({ v: 1, id: 1, method, params: JSON.parse(params) }) + '\\n');
    else if ('error' in line || line.id === 1) done(line);
  }
});
sock.write(JSON.stringify({ v: 1, hello: 'cli', token: readFileSync(tokenFile, 'utf8').trim(), ...named }) + '\\n');
`;

const LEAVES = `import { existsSync, readFileSync } from 'node:fs';
import net from 'node:net';
const [socket, tokenFile, asked] = process.argv.slice(1);
const call = () => {
  const lines = [{ v: 1, hello: 'cli', token: readFileSync(tokenFile, 'utf8').trim() }, { v: 1, id: 1, method: 'hub.drain', params: { on: true } }];
  net.connect(socket).on('error', () => setTimeout(call, 5)).write(lines.map((line) => JSON.stringify(line) + '\\n').join(''));
};
call();
setInterval(() => { if (existsSync(asked) && readFileSync(asked, 'utf8').includes(String(process.pid))) process.exit(0); }, 5);
`;

const BOARD = {
  format: 1, profile: 'board', title: 'Board', description: 'A board an agent draws.', size: [320, 200],
  items: { bar: { id: 'bar', kind: 'rect@1', name: 'Bar', order: 'a0', params: { box: [16, 60, 80, 16], paint: { fill: { role: 'ink' } } } } },
};

async function fromAgent(w: World, peer: 'own' | 'none' | 'forged', method: string, params: Line = {}): Promise<Line> {
  const probe = join(w.h.tmp, 'probe.mjs');
  writeFileSync(probe, PROBE);
  const quoted = [NODE, probe, w.hub.socket, join(w.hub.root, 'control.token'), peer, method, JSON.stringify(params)].map((a) => `'${a.replace(/'/g, `'\\''`)}'`).join(' ');
  const ran = await w.claude.exec(quoted, w.worktree);
  if (ran.code !== 0) throw Error(`BLOCKED: the probe failed in the agent's shell: ${shown(ran)}`);
  return JSON.parse(ran.stdout) as Line;
}

const refusedWithRole = (reply: Line) => reply.error?.code === 'role';

it('a process in an agent session\'s tree that leaves its peer out of the cli hello, or forges it, is refused numbers.refresh with role; you are served from your terminal', async () => {
  const w = await world();
  await waitFor(async () => refusedWithRole(await fromAgent(w, 'own', 'numbers.refresh')), 60_000, `numbers.refresh, naming its own process, refused inside agent session ${w.s.id}'s tree`);
  for (const peer of ['none', 'forged'] as const) {
    const reply = await fromAgent(w, peer, 'numbers.refresh');
    expect(refusedWithRole(reply), `numbers.refresh with the peer ${peer === 'none' ? 'left out' : 'forged'}, from agent session ${w.s.id}'s tree: ${JSON.stringify(reply)}`).toBe(true);
  }
  const yours = await deep(w.h.home, ['numbers', 'refresh', '--json']);
  expect(yours.code, `deep numbers refresh from your terminal: ${shown(yours)}`).toBe(0);
}, 600_000);

it('a process in an agent session\'s tree is refused land.round, land.judge, work.once, workspace.revert, record.backup and acceptance.start with role, and nothing lands', async () => {
  const w = await world();
  await waitFor(async () => refusedWithRole(await fromAgent(w, 'own', 'numbers.refresh')), 60_000, `numbers.refresh, naming its own process, refused inside agent session ${w.s.id}'s tree`);
  const calls: [string, Line][] = [
    ['land.round', { repo: w.worktree }],
    ['land.judge', { repo: w.worktree }],
    ['work.once', { repo: w.worktree, issues: [1] }],
    ['workspace.revert', { id: 'ws-1' }],
    ['record.backup', { folder: join(w.h.tmp, 'backup') }],
    ['acceptance.start', { issue: 1, repo: w.worktree }],
  ];
  const replies: Record<string, Line> = {};
  for (const [method, params] of calls) replies[method] = await fromAgent(w, 'own', method, params);
  expect(Object.entries(replies).filter(([, reply]) => !refusedWithRole(reply)), `served or refused for another reason, from agent session ${w.s.id}'s tree`).toEqual([]);
  expect((await allEvents(w.hub)).filter((e) => e.kind === 'landing.made')).toEqual([]);
}, 600_000);

it.each([['its transcript kept', true], ['its transcript gone', false]])('before the next hook of an agent session, %s, a hub that has just restarted refuses its tree numbers.refresh with role and draws what it shows as its own', async (_, kept) => {
  const w = await world();
  await gateProbe(w);
  await gateProbe(w);
  await waitFor(async () => refusedWithRole(await fromAgent(w, 'own', 'numbers.refresh')), 60_000, `numbers.refresh, naming its own process, refused inside agent session ${w.s.id}'s tree`);
  const gone = once(w.hub.child, 'exit');
  process.kill(w.hub.pid, 'SIGTERM');
  await gone;
  if (!kept) rmSync(w.s.transcript);
  w.hub = await startHub(w.h.home);
  const reply = await fromAgent(w, 'own', 'numbers.refresh');
  expect(refusedWithRole(reply), `numbers.refresh after the restart, from agent session ${w.s.id}'s tree: ${JSON.stringify(reply)}`).toBe(true);
  const board = join(w.h.tmp, 'board.json');
  writeFileSync(board, JSON.stringify(BOARD));
  const drawn = await w.claude.exec(`'${NODE}' '${CLI}' show --doc 01JB6311D00000000000000001 --document '${board}' --json`, w.worktree);
  expect(drawn.code, `deep show after the restart, from agent session ${w.s.id}'s tree: ${shown(drawn)}`).toBe(0);
  expect((await allEvents(w.hub)).filter((e) => e.kind === 'doc.patched').map((e) => e.session)).toEqual([w.s.id]);
}, 600_000);

it('a command sent to a hub that is starting runs for nobody once its process has ended while the hub asks the system who sent it', async () => {
  await withHub(async (root, home, hub) => {
    const [socket, token, slow, asked] = [join(root, 'hub.sock'), join(root, 'control.token'), join(home, 'slow'), join(home, 'asked')];
    mkdirSync(slow);
    writeFileSync(join(slow, 'ps'), `#!/bin/sh\necho "$@" >> '${asked}'\nsleep 1\nexec /bin/ps "$@"\n`, { mode: 0o755 });
    let left: Promise<unknown[]> | undefined;
    await hub.restart({ PATH: `${slow}:${process.env.PATH}` }, () => {
      left = once(spawn(NODE, ['--input-type=module', '-e', LEAVES, socket, token, asked], { stdio: 'inherit' }), 'exit');
    });
    expect(await left).toEqual([0, null]);
    const health = await (await client(socket, readFileSync(token, 'utf8').trim()))('hub.health', {});
    expect(health.drain).toBeUndefined();
  });
}, 600_000);

it('a drain taken on a connection the hub greeted while it started is held by the process the OS reports', async () => {
  await withHub(async (root, _home, hub) => {
    const socket = join(root, 'hub.sock');
    const connected = () => client(socket, readFileSync(join(root, 'control.token'), 'utf8').trim());
    let drained: Promise<unknown> | undefined;
    await hub.restart({}, () => {
      drained = vi.waitFor(() => { if (!existsSync(socket)) throw Error("the hub's socket isn't there yet"); }, { timeout: 60_000, interval: 5 })
        .then(async () => (await connected())('hub.drain', { on: true }));
    });
    await drained;
    const health = await (await connected())('hub.health', {});
    expect((health.drain as { holder: { pid: number } | null }).holder?.pid).toBe(process.pid);
  });
}, 600_000);
