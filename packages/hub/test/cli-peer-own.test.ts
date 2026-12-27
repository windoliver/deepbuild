import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { NODE, allEvents, childEnv, cleanup, deep, newSession, own, payload, shown, waitFor, world, type Line, type World } from '../../../tests/acceptance/19/authority/helpers.ts';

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

const PROBE = `import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
const [hook, input, socket, tokenFile, calls, started, go] = process.argv.slice(2);
const ran = spawnSync(hook, ['claude-code', 'SessionStart'], { input: readFileSync(input, 'utf8'), encoding: 'utf8' });
writeFileSync(started, JSON.stringify({ code: ran.status, stderr: ran.stderr }));
const replies = [];
const out = (line) => { process.stdout.write(JSON.stringify(line)); process.exit(0); };
// deadline: a hub that never answers ends the probe with what it saw instead of hanging the test
setTimeout(() => out({ unanswered: replies }), 300_000);
const next = (list) => {
  if (!list.length) return out(replies);
  const [method, params, peer] = list[0];
  const sock = net.connect(socket);
  let buffer = '';
  sock.setEncoding('utf8').on('data', (chunk) => {
    buffer += chunk;
    for (let i; (i = buffer.indexOf('\\n')) >= 0; buffer = buffer.slice(i + 1)) {
      const line = JSON.parse(buffer.slice(0, i));
      if ('role' in line) sock.write(JSON.stringify({ v: 1, id: 1, method, params }) + '\\n');
      else if ('error' in line || line.id === 1) { replies.push([method, peer ? 'named another process' : 'named none', line]); sock.destroy(); next(list.slice(1)); }
    }
  });
  sock.write(JSON.stringify({ v: 1, hello: 'cli', token: readFileSync(tokenFile, 'utf8').trim(), ...(peer ? { peer } : {}) }) + '\\n');
};
const wait = () => (existsSync(go) ? next(JSON.parse(calls)) : setTimeout(wait, 50));
wait();
`;

it('a live session\'s own agent process, naming no peer or a process outside its tree, is refused the six CLI-only calls with role, and nothing lands', async () => {
  const w = await world();
  // deadline: the harness's session starts within seconds; a minute means its hooks never reached the hub
  await waitFor(async () => (await allEvents(w.hub)).some((e) => e.kind === 'session.start' && e.session === w.s.id), 60_000, `session ${w.s.id}'s start`);
  const s = newSession(w.h.home, w.worktree);
  const probe = join(w.h.tmp, 'probe-own.mjs');
  const input = join(w.h.tmp, 'session-start.json');
  const started = join(w.h.tmp, 'own-started');
  const go = join(w.h.tmp, 'own-go');
  writeFileSync(probe, PROBE);
  writeFileSync(input, JSON.stringify(payload(s, 'SessionStart')));
  const runner = { pid: process.pid, start: execFileSync(PS, ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim() };
  const calls = SIX.flatMap(([method, params]) => [[method, params(w)], [method, params(w), runner]]);
  const child = spawn(NODE, [probe, w.hookBinary, input, w.hub.socket, join(w.hub.root, 'control.token'), JSON.stringify(calls), started, go], { cwd: w.worktree, env: childEnv(w.h.home), stdio: ['ignore', 'pipe', 'pipe'] });
  own(child.pid);
  let stdout = '';
  child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
  const exited = new Promise<number | null>((resolve) => child.on('close', resolve));
  // deadline: deep-hook's SessionStart exits within seconds; a minute means it never ran
  await waitFor(async () => existsSync(started), 60_000, 'the probe\'s SessionStart hook');
  const hook = JSON.parse(readFileSync(started, 'utf8')) as { code: number; stderr: string };
  if (hook.code !== 0) throw Error(`BLOCKED: deep-hook SessionStart, run by the probe, exited ${hook.code}: ${hook.stderr.slice(-400)}`);
  // deadline: the hub records a session's start within seconds of its hook
  await waitFor(async () => (await allEvents(w.hub)).some((e) => e.kind === 'session.start' && e.session === s.id), 60_000, `the probe's session ${s.id}'s start`)
    .catch((error: Error) => { throw Error(`BLOCKED: ${error.message}`); });
  writeFileSync(go, '');
  const code = await exited;
  const replies = JSON.parse(stdout) as [string, string, Line][];
  expect(code, `the probe's exit: ${stdout.slice(-400)}`).toBe(0);
  expect(replies.map(([method]) => method), 'the twelve calls were made').toEqual(SIX.flatMap(([method]) => [method, method]));
  expect(replies.filter(([, , reply]) => reply.error?.code !== 'role'), `served or refused for another reason, from session ${s.id}'s own agent process`).toEqual([]);
  expect((await allEvents(w.hub)).filter((e) => e.kind === 'landing.made')).toEqual([]);
  const yours = await deep(w.h.home, ['numbers', 'refresh', '--json']);
  expect(yours.code, `deep numbers refresh from your terminal: ${shown(yours)}`).toBe(0);
}, 900_000);
