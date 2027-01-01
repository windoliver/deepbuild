import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, it } from 'vitest';
import { agentWorld, callTool, cleanup, valueOf, type Line } from '../../../tests/acceptance/26/helpers.ts';

afterAll(cleanup, 30_000);

const sh = (script: string, ms = 20_000): string => { try { return execFileSync('/bin/sh', ['-c', script], { encoding: 'utf8', timeout: ms, maxBuffer: 32 << 20 }).trim(); } catch (e) { return `(${(e as Error).message.slice(0, 300)})`; } };
const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

it('what the built-in book compiles, and for how long', async () => {
  const { home, agent, hub, session } = await agentWorld({ prompt: 'Make a fun pop-up book about energy for kids.' });
  mkdirSync(join(home, '.cache'), { mode: 0o700 });
  const say = (text: string) => console.log(`DIAG ${new Date().toISOString().slice(11, 23)} ${text.replaceAll(home, '~')}`);
  const file = join(home, 'diag-compiles.txt');
  let told = 0;
  const compiles = () => {
    if (!existsSync(file)) return;
    const lines = readFileSync(file, 'utf8').split('\n').slice(0, -1);
    for (const line of lines.slice(told)) if (line.startsWith('begin ') || Number(line.split(' ')[1]) >= 200) say(`  ${line}`);
    told = lines.length;
    const open = lines.filter(l => l.startsWith('begin ')).length - lines.filter(l => l.startsWith('end ')).length;
    say(`  ${lines.filter(l => l.startsWith('end ')).length} made, ${open} open, ${lines.filter(l => l.startsWith('end ')).reduce((s, l) => s + Number(l.split(' ')[1]), 0)} ms in all`);
  };
  const call = async (what: string, name: string, args: Line) => {
    await agent.stamp(hub, session, name, args);
    const began = Date.now();
    const o = await callTool(agent, name, args, 200_000);
    say(`${what} took ${Date.now() - began} ms, ${o.isError ? 'ERROR' : 'ok'} ${JSON.stringify(o.value).slice(0, 400)}`);
    return o;
  };
  const gallery = valueOf(await call('gallery', 'deep_kinds', { op: 'gallery' }), 'gallery');
  const document = JSON.stringify({ example: gallery.examples.find((entry: Line) => entry.title.includes('pop-up book')).hash });
  const show = { doc: null, document, t: '2.38s', include: ['issues', 'pixels'] };
  const began = Date.now();
  const first = call('the first show', 'deep_show', show);
  const pid = async () => { for (let n = 0; n < 50; n++) { const p = sh(`pgrep -P ${hub.pid} -f 'deep-show canvas'`).split('\n')[0]!; if (/^\d+$/.test(p)) return p; await sleep(200); } return ''; };
  const core = await pid();
  const spent = () => Number(sh(`ps -o cputimes= -p ${core}`));
  let still = 0;
  let last = -1;
  const looks = [8, 20, 45, 90, 180, 360, 720];
  while (still < 3 && Date.now() - began < 1_500_000) {
    await sleep(5_000);
    const s = Math.round((Date.now() - began) / 1000);
    const cpu = spent();
    still = cpu - last < 1 ? still + 1 : 0;
    last = cpu;
    say(`at ${s} s, core ${core} has spent ${cpu} s, load ${sh('cut -d" " -f1 /proc/loadavg')}`);
    compiles();
    if (looks.length && s >= looks[0]!) {
      looks.shift();
      const busy = sh(`ps -L -o tid=,cputimes= -p ${core} | sort -k2 -n -r | head -1 | awk '{print $1}'`);
      say(`STACK at ${s} s, busy thread ${busy}\n${sh(`gdb -p ${core} -batch -nx -ex 'set pagination off' -ex 'set debuginfod enabled off' -ex 'info threads' -ex 'thread find ${busy}' -ex 'thread apply all bt 45' 2>&1 | grep -vE '^\\[New LWP|warning:' | cut -c1-220 | head -260`, 60_000)}`);
    }
  }
  await first;
  say(`quiet after ${Math.round((Date.now() - began) / 1000)} s; caches ${sh(`du -sh ${home}/.cache/* ${home}/.nv ${home}/.deepbuild 2>/dev/null | tr '\\n' ';'`)}`);
  compiles();
  say(`kept files ${sh(`find ${home}/.cache ${home}/.nv -type f -printf '%TT %s %P;' 2>/dev/null`).slice(0, 1500)}`);
  await call('a second show, same core', 'deep_show', show);
  compiles();
  process.kill(Number(core), 'SIGTERM');
  await sleep(3_000);
  await call('a third show, a new core in the same home', 'deep_show', show);
  await sleep(1_000);
  compiles();
  say(`caches ${sh(`du -sh ${home}/.nv ${home}/.cache/* 2>/dev/null | tr '\\n' ';'`)}`);
  say(`hub said ${hub.output().slice(-2500)}`);
}, 1_900_000);
