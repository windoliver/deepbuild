import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { NODE, allEvents, binOf, cleanup, deep, shown, waitFor, world, type Line, type World } from '../../../tests/acceptance/19/authority/helpers.ts';

afterEach(cleanup, 60_000);

const PS = ['/bin/ps', '/usr/bin/ps'].find((p) => existsSync(p))!;
const SIX: [string, (w: World) => Line][] = [
  ['land.round', (w) => ({ repo: w.worktree })],
  ['land.judge', (w) => ({ repo: w.worktree })],
  ['work.once', (w) => ({ repo: w.worktree, issues: [1] })],
  ['workspace.revert', () => ({ id: 'ws-1' })],
  ['record.backup', (w) => ({ folder: join(w.h.tmp, 'backup') })],
  ['acceptance.start', (w) => ({ issue: 1, repo: w.worktree })],
];

const PROBE = `import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
const [socket, tokenFile, method, params, pid, start, helloed, go] = process.argv.slice(2);
const sock = net.connect(socket);
const done = (line) => { process.stdout.write(JSON.stringify(line)); sock.destroy(); process.exit(0); };
// deadline: a hub that never answers ends the probe with what it saw instead of hanging the agent's shell
setTimeout(() => done({ unanswered: method }), 120_000);
const call = () => existsSync(go) ? sock.write(JSON.stringify({ v: 1, id: 1, method, params: JSON.parse(params) }) + '\\n') : setTimeout(call, 50);
let buffer = '';
sock.setEncoding('utf8').on('data', (chunk) => {
  buffer += chunk;
  for (let i; (i = buffer.indexOf('\\n')) >= 0; buffer = buffer.slice(i + 1)) {
    const line = JSON.parse(buffer.slice(0, i));
    if ('role' in line) { writeFileSync(helloed, ''); call(); }
    else if ('error' in line || line.id === 1) done(line);
  }
});
sock.write(JSON.stringify({ v: 1, hello: 'cli', token: readFileSync(tokenFile, 'utf8').trim(), peer: { pid: Number(pid), start } }) + '\\n');
`;

async function unreadAtHello(w: World, method: string, params: Line): Promise<Line> {
  const probe = join(w.h.tmp, 'probe-unread.mjs');
  const fails = join(w.h.tmp, 'ps-fails');
  const helloed = join(w.h.tmp, 'helloed');
  const go = join(w.h.tmp, 'go');
  writeFileSync(probe, PROBE);
  writeFileSync(join(binOf(w.h.home), 'ps'), `#!/bin/sh\nif [ -e '${fails}' ]; then echo 'ps: the process table cannot be read' >&2; exit 1; fi\nexec '${PS}' "$@"\n`);
  chmodSync(join(binOf(w.h.home), 'ps'), 0o755);
  for (const f of [helloed, go]) rmSync(f, { force: true });
  writeFileSync(fails, '');
  const runner = execFileSync(PS, ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
  const quoted = [NODE, probe, w.hub.socket, join(w.hub.root, 'control.token'), method, JSON.stringify(params), String(process.pid), runner, helloed, go].map((a) => `'${a.replace(/'/g, `'\\''`)}'`).join(' ');
  const ran = w.claude.exec(quoted, w.worktree);
  try {
    // deadline: the hub answers a hello within seconds; a minute means the probe never reached it
    await waitFor(async () => existsSync(helloed), 60_000, `the hub's answer to the probe's hello for ${method}`);
  } finally {
    rmSync(fails, { force: true });
  }
  writeFileSync(go, '');
  const done = await ran;
  if (done.code !== 0) throw Error(`BLOCKED: the probe failed in the agent's shell: ${shown(done)}`);
  return JSON.parse(done.stdout) as Line;
}

it('a process in an agent session\'s tree whose start the hub can\'t read at its cli hello, naming a process outside the tree, is refused the six CLI-only calls with role once reads work again, and nothing lands', async () => {
  const w = await world();
  // deadline: the harness's session starts within seconds; a minute means its hooks never reached the hub
  await waitFor(async () => (await allEvents(w.hub)).some((e) => e.kind === 'session.start' && e.session === w.s.id), 60_000, `session ${w.s.id}'s start`);
  const replies: [string, Line][] = [];
  for (const [method, params] of SIX) replies.push([method, await unreadAtHello(w, method, params(w))]);
  expect(replies.filter(([, reply]) => reply.error?.code !== 'role'), `served or refused for another reason, from agent session ${w.s.id}'s tree, its start unread at the hello`).toEqual([]);
  expect((await allEvents(w.hub)).filter((e) => e.kind === 'landing.made')).toEqual([]);
  const yours = await deep(w.h.home, ['numbers', 'refresh', '--json']);
  expect(yours.code, `deep numbers refresh from your terminal, after the reads work again: ${shown(yours)}`).toBe(0);
}, 900_000);
