import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { afterAll, it } from 'vitest';
import { agentWorld, callTool, cleanup, events, valueOf, type Line } from '../../../tests/acceptance/26/helpers.ts';

afterAll(cleanup, 30_000);

const sh = (script: string): string => { try { return execFileSync('/bin/sh', ['-c', script], { encoding: 'utf8', timeout: 8_000 }).trim(); } catch (e) { return `(${(e as Error).message.slice(0, 120)})`; } };

it.each(['first home', 'second home'])('a first show, timed by its parts, in a %s', async (which) => {
  const { home, agent, hub, session } = await agentWorld({ prompt: 'Make a fun pop-up book about energy for kids.' });
  const say = (text: string) => console.log(`DIAG ${which} ${new Date().toISOString().slice(11, 23)} ${text.replaceAll(home, '~')}`);
  const call = async (what: string, name: string, args: Line) => {
    await agent.stamp(hub, session, name, args);
    const began = Date.now();
    const looks = setInterval(() => {
      say(`${what} at ${Math.round((Date.now() - began) / 1000)} s, load ${sh('cut -d" " -f1 /proc/loadavg')}`);
      for (const pid of sh(`pgrep -g ${hub.pid}; pgrep -P ${hub.pid}; pgrep -f ${join(home, '.deepbuild')}`).split(/\s+/).filter((p, i, a) => /^\d+$/.test(p) && a.indexOf(p) === i)) {
        say(`  ${sh(`ps -o pid=,etimes=,cputimes=,rss=,args= -p ${pid} | cut -c1-150`)}`);
        say(`  ${sh(`ps -L -o comm=,cputimes=,wchan= -p ${pid} | sort -k2 -n -r | head -5 | tr '\\n' ';'`)}`);
      }
    }, 10_000);
    try {
      const o = await callTool(agent, name, args, 200_000);
      say(`${what} took ${Date.now() - began} ms, ${o.isError ? 'ERROR' : 'ok'} ${JSON.stringify(o.value).slice(0, 260)}`);
      return o;
    } finally { clearInterval(looks); }
  };
  const gallery = valueOf(await call('gallery', 'deep_kinds', { op: 'gallery' }), 'gallery');
  const book = gallery.examples.find((entry: Line) => entry.title.includes('pop-up book'));
  const document = JSON.stringify({ example: book.hash });
  await call('show without a picture', 'deep_show', { doc: null, document, include: ['issues'] });
  for (const n of [1, 2, 3, 4]) {
    const o = await call(`show with a picture, try ${n}`, 'deep_show', { doc: null, document, t: '2.38s', include: ['issues', 'pixels'] });
    if (!o.isError && n > 1) break;
  }
  for (const e of (await events(hub)).slice(-40)) say(`event ${new Date(e.ts).toISOString().slice(11, 23)} ${e.kind} ${JSON.stringify(e.data).slice(0, 200)}`);
  say(`caches ${sh(`du -sh ${home}/.cache/* ${home}/.nv ${home}/.deepbuild 2>/dev/null | tr '\\n' ';'`)}`);
  say(`hub said ${hub.output().slice(-2500)}`);
}, 900_000);
