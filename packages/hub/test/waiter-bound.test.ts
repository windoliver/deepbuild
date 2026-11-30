import { spawn } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, watch, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { ulid } from '../src/wire.js';
import { client, hookLine, mcp, reply, session, withHub } from './hub.js';

const HOOK = fileURLToPath(new URL('../../../target/debug/deep-hook', import.meta.url));
// deadline: a wake that never comes ends the race as 'still waiting', in place of hanging the test.
const late = (ms: number) => new Promise((done) => setTimeout(done, ms));

function firstAsk(root: string): Promise<string> {
  const read = () => {
    const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
    try { return (db.prepare('SELECT id FROM asks').get() as { id: string } | undefined)?.id; } catch { return undefined; } finally { db.close(); }
  };
  return new Promise((resolve, reject) => {
    const watcher = watch(root);
    // deadline: an ask the record never holds fails the test, naming it, in place of hanging it.
    const timer = setTimeout(() => { watcher.close(); reject(Error('the ask never reached the record')); }, 30_000);
    const look = () => { const id = read(); if (id) { clearTimeout(timer); watcher.close(); resolve(id); } };
    watcher.on('change', look);
    look();
  });
}

function rawWaiter(sock: string, session: string, on: string, gate = '', mark = '', bound = () => {}): Promise<{ pid: number; lines: Record<string, unknown>[] }> {
  const script = `const s=require('net').connect(process.argv[1]);let got='',n=0;s.setEncoding('utf8');
s.on('data',(d)=>{got+=d;const ls=got.split('\\n');while(ls.length-1>n){const l=JSON.parse(ls[n++]);console.log(JSON.stringify(l));
if('hello' in l)s.write(JSON.stringify({v:1,hello:'waiter',session:process.argv[2]})+'\\n');
else if(typeof l.role==='string'){const go=()=>{if(process.argv[4]&&!require('fs').existsSync(process.argv[4]))return setTimeout(go,50);s.write(JSON.stringify({v:1,id:'w1',method:'session.wait',params:{session:process.argv[3],cwd:'',since:Date.now()}})+'\\n');};go();}
else process.exit(0);}});s.on('close',()=>process.exit(0));setTimeout(()=>process.exit(0),8000);`;
  const child = spawn(process.execPath, ['-e', script, sock, session, on, gate, mark], { stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  child.stdout.on('data', (d: Buffer) => { out += d.toString(); if (out.includes('"role":"waiter:')) bound(); });
  return new Promise((resolve) => child.on('exit', () => resolve({ pid: child.pid!, lines: out.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>) })));
}

it('wakes an idle session through its waiter with control.token gone, and binds a waiter only to its own session', async () => {
  const a = '7c4d5e60-1851-4222-8333-44445555aaaa';
  const b = '7c4d5e60-1851-4222-8333-44445555bbbb';
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  try {
    await withHub(async (root, home, hub) => {
      writeFileSync(join(root, 'config.json'), JSON.stringify({ asks: { deadline: { taste: '3d' }, default: { taste: 'recommended' } } }));
      writeFileSync(join(home, 'confirm'), 'confirmed\n');
      await hub.restart({ DEEP_HUB_TEST_CONFIRM: join(home, 'confirm') });
      const sock = join(root, 'hub.sock');
      const sa = session(home, a);
      const sb = session(home, b);
      for (const event of ['SessionStart', 'Stop']) await reply(sock, hookLine(ulid(Date.now()), event, sa.payload(event, event === 'Stop' ? { stop_hook_active: false } : { source: 'startup' }), { ppid: process.pid }));
      for (const event of ['SessionStart', 'Stop']) await reply(sock, hookLine(ulid(Date.now()), event, sb.payload(event, event === 'Stop' ? { stop_hook_active: false } : { source: 'startup' }), { ppid: other.pid }));

      const posing = await rawWaiter(sock, b, b);
      expect(JSON.stringify(posing.lines[1]), 'the hello as B\'s waiter').toContain(`"code":"role"`);
      expect(JSON.stringify(posing.lines[1])).toContain(`Process ${posing.pid} can't wait as session ${b}'s waiter: it isn't a child of session ${b}'s agent, process ${other.pid}`);
      const asking = await rawWaiter(sock, a, b);
      expect(asking.lines[1], 'bound to A').toMatchObject({ role: `waiter:${a}` });
      expect(JSON.stringify(asking.lines[2])).toContain(`This waiter is bound to session ${a} by its agent, process ${process.pid}`);

      const tools = mcp(home, sa.work, false);
      await tools.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
      void tools.call('deep_ask', { kind: 'taste', question: 'Which road?', options: [{ id: 'first', label: 'North' }, { id: 'second', label: 'South' }], recommended: 'second' }).catch(() => undefined);
      const ask = await firstAsk(root);
      tools.close();
      const token = readFileSync(join(root, 'control.token'), 'utf8').trim();
      rmSync(join(root, 'control.token'));

      const cli = await client(sock, token);
      await cli('ask.answer', { ask: `ask:${ask}`, option: 'first' });
      const waiter = spawn(HOOK, ['claude-code', 'waiter'], { env: { ...process.env, HOME: home }, stdio: ['pipe', 'ignore', 'pipe'] });
      let said = '';
      waiter.stderr.on('data', (d: Buffer) => { said += d.toString(); });
      const exited = new Promise<number | null>((done) => waiter.on('exit', (code) => done(code)));
      waiter.stdin.end(JSON.stringify(sa.payload('Stop', { stop_hook_active: false })));
      const code = await Promise.race([exited, late(10_000).then(() => 'still waiting' as const)]);
      if (code === 'still waiting') waiter.kill('SIGTERM');
      expect(code, `the waiter wakes the session with the answer to ask:${ask}; stderr: ${said}`).toBe(2);
      expect(said).toContain('North');
    });
  } finally {
    other.kill('SIGTERM');
  }
}, 120_000);

it('binds the waiter of an idle session the restarted hub has not heard from, by the agent the last hub watched', async () => {
  const id = '7c4d5e60-1851-4222-8333-44445555cccc';
  await withHub(async (root, home, hub) => {
    writeFileSync(join(root, 'config.json'), JSON.stringify({ asks: { deadline: { taste: '3d' }, default: { taste: 'recommended' } } }));
    writeFileSync(join(home, 'confirm'), 'confirmed\n');
    const env = { DEEP_HUB_TEST_CONFIRM: join(home, 'confirm') };
    await hub.restart(env);
    const sock = join(root, 'hub.sock');
    const s = session(home, id);
    for (const event of ['SessionStart', 'Stop']) await reply(sock, hookLine(ulid(Date.now()), event, s.payload(event, event === 'Stop' ? { stop_hook_active: false } : { source: 'startup' }), { ppid: process.pid }));
    const tools = mcp(home, s.work, false);
    await tools.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    void tools.call('deep_ask', { kind: 'taste', question: 'Which road?', options: [{ id: 'first', label: 'North' }, { id: 'second', label: 'South' }], recommended: 'second' }).catch(() => undefined);
    const ask = await firstAsk(root);
    tools.close();
    await hub.restart(env);
    const cli = await client(sock, readFileSync(join(root, 'control.token'), 'utf8').trim());
    await cli('ask.answer', { ask: `ask:${ask}`, option: 'first' });
    const waiter = spawn(HOOK, ['claude-code', 'waiter'], { env: { ...process.env, HOME: home }, stdio: ['pipe', 'ignore', 'pipe'] });
    let said = '';
    waiter.stderr.on('data', (d: Buffer) => { said += d.toString(); });
    const exited = new Promise<number | null>((done) => waiter.on('exit', (code) => done(code)));
    waiter.stdin.end(JSON.stringify(s.payload('Stop', { stop_hook_active: false })));
    const code = await Promise.race([exited, late(10_000).then(() => 'still waiting' as const)]);
    if (code === 'still waiting') waiter.kill('SIGTERM');
    expect(code, `the waiter wakes the session with the answer to ask:${ask}; stderr: ${said}`).toBe(2);
    expect(said).toContain('North');
  });
}, 120_000);

it('tells the waiter of a session that ended it is done, and binds none in a process that runs several threads', async () => {
  const c = '7c4d5e60-1851-4222-8333-44445555dddd';
  const x = '7c4d5e60-1851-4222-8333-44445555eeee';
  await withHub(async (root, home) => {
    const sock = join(root, 'hub.sock');
    const sc = session(home, c);
    await reply(sock, hookLine(ulid(Date.now()), 'SessionStart', sc.payload('SessionStart', { source: 'startup' }), { ppid: process.pid }));
    const gate = join(home, 'go');
    let bound = () => {};
    const isBound = new Promise<void>((done) => { bound = done; });
    const ending = rawWaiter(sock, c, c, gate, '', () => bound());
    await isBound;
    await reply(sock, hookLine(ulid(Date.now()), 'SessionEnd', sc.payload('SessionEnd', { reason: 'prompt_input_exit' }), { ppid: process.pid }));
    writeFileSync(gate, '');
    const ended = await ending;
    expect(ended.lines[1], 'bound to C while it ran').toMatchObject({ role: `waiter:${c}` });
    expect(ended.lines[2], `done once C ended: ${JSON.stringify(ended.lines[2])}`).toMatchObject({ result: { exit: `session ${c} has ended.` } });
    const late = await rawWaiter(sock, c, c);
    expect(late.lines[2], `a late waiter is done: ${JSON.stringify(late.lines)}`).toMatchObject({ result: { exit: `session ${c} has ended.` } });
    const work = join(home, 'work');
    await reply(sock, hookLine(ulid(Date.now()), 'SessionStart', { session_id: x, transcript_path: null, cwd: work, hook_event_name: 'SessionStart', source: 'startup', model: 'gpt-5' }, { agent: 'codex', ppid: process.pid }));
    const codex = await rawWaiter(sock, x, x);
    expect(JSON.stringify(codex.lines[1]), 'a Codex thread binds no waiter').toContain('runs several threads');
  });
}, 120_000);

it('binds the waiter of a session a /compact rotated in its process: its IDs are one thread', async () => {
  const g = '7c4d5e60-1851-4222-8333-444455551111';
  const h = '7c4d5e60-1851-4222-8333-444455552222';
  await withHub(async (root, home) => {
    const sock = join(root, 'hub.sock');
    const sg = session(home, g);
    const sh = session(home, h);
    await reply(sock, hookLine(ulid(Date.now()), 'SessionStart', sg.payload('SessionStart', { source: 'startup' }), { ppid: process.pid }));
    await reply(sock, hookLine(ulid(Date.now()), 'SessionStart', sh.payload('SessionStart', { source: 'compact' }), { ppid: process.pid }));
    const bound = await rawWaiter(sock, h, h);
    expect(bound.lines[1], `bound to ${h}: ${JSON.stringify(bound.lines[1])}`).toMatchObject({ role: `waiter:${h}` });
  });
}, 120_000);

function reusedPs(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ps-1851-'));
  const real = ['/bin/ps', '/usr/bin/ps'].find((path) => { try { readFileSync(path); return true; } catch { return false; } })!;
  writeFileSync(join(dir, 'ps'), `#!${process.execPath}
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const args = process.argv.slice(2);
const ps = (a) => execFileSync(${JSON.stringify(real)}, a, { encoding: 'utf8' });
const lstart = (d) => d.toDateString().slice(0, 10) + ' ' + d.toTimeString().slice(0, 8) + ' ' + d.getFullYear();
let out;
try { out = ps(args); } catch (error) { process.stdout.write(error.stdout ?? ''); process.exit(error.status ?? 1); }
if (args.join(' ') === '-o lstart= -p ' + args[3]) {
  let line = '';
  try { line = ps(['-o', 'args=', '-p', args[3]]); } catch {}
  const seen = ${JSON.stringify(dir)} + '/seen.' + args[3];
  if (line.includes('reused-later')) out = lstart(new Date(Date.now() + 3600_000)) + '\\n';
  else if (line.includes('reused-meanwhile')) {
    if (fs.existsSync(seen)) out = lstart(new Date(Date.parse(out.trim()) + 86400_000)) + '\\n';
    fs.writeFileSync(seen, '');
  }
}
process.stdout.write(out);
`);
  chmodSync(join(dir, 'ps'), 0o755);
  return dir;
}

it('binds no waiter whose PID names a process that started after its connection came in, or changed while the hub looked', async () => {
  const r = '7c4d5e60-1851-4222-8333-444455553333';
  const dir = reusedPs();
  try {
    await withHub(async (root, home) => {
      const sock = join(root, 'hub.sock');
      const sr = session(home, r);
      await reply(sock, hookLine(ulid(Date.now()), 'SessionStart', sr.payload('SessionStart', { source: 'startup' }), { ppid: process.pid }));
      const own = await rawWaiter(sock, r, r);
      expect(own.lines[1], `the agent's own child binds: ${JSON.stringify(own.lines[1])}`).toMatchObject({ role: `waiter:${r}` });
      const later = await rawWaiter(sock, r, r, '', 'reused-later');
      expect(JSON.stringify(later.lines[1]), 'a start past the connection').toContain(`Process ${later.pid} started after this connection was made`);
      const meanwhile = await rawWaiter(sock, r, r, '', 'reused-meanwhile');
      expect(JSON.stringify(meanwhile.lines[1]), 'a start that changed while the hub looked').toContain(`Process ${meanwhile.pid} changed while the hub looked at it`);
    }, { PATH: `${dir}:${process.env.PATH}` });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 120_000);
