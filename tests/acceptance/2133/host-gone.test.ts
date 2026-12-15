import { afterEach, describe, expect, it } from 'vitest';
import { Serve, killIfAlive, openCall, pidsOf, useShow } from './helpers.ts';

const show = useShow();
const serves: Serve[] = [];
const pids: number[] = [];
afterEach(() => {
  for (const s of serves.splice(0)) s.stop();
  killIfAlive(pids.splice(0));
});

async function serveWithOneTerminal(): Promise<{ serve: Serve; host: number }> {
  const serve = new Serve(show());
  serves.push(serve);
  expect(await serve.send({})).toEqual({ ok: true });
  const opened = await serve.send(openCall('t1'));
  expect(opened?.['opened'], JSON.stringify(opened)).toBe(true);
  pids.push(...pidsOf(opened));
  return { serve, host: pidsOf(opened)[0]! };
}

async function timedCells(serve: Serve): Promise<{ reply: Record<string, unknown> | null; ms: number }> {
  const from = performance.now();
  const reply = await serve.send({ call: 'cells', terminal: 't1' }, 10_000);
  return { reply, ms: performance.now() - from };
}

describe('#2133 a query to a terminal whose host has ended answers host_gone at once', () => {
  it('after the host PID is killed with SIGKILL, a cells line is answered {"code":"host_gone"} within 2 s', async () => {
    const { serve, host } = await serveWithOneTerminal();
    process.kill(host, 'SIGKILL');
    const { reply, ms } = await timedCells(serve);
    expect(reply, `the reply within 10 s (waited ${Math.round(ms)} ms)`).toEqual({ code: 'host_gone' });
    expect(ms, 'the host_gone reply arrives within 2 s').toBeLessThanOrEqual(2_000);
  }, 120_000);

  it('planted twin: with the host alive, a cells line is answered with the grid within 2 s', async () => {
    const { serve } = await serveWithOneTerminal();
    const { reply, ms } = await timedCells(serve);
    expect(reply, 'a reply within 10 s').not.toBeNull();
    expect(reply!['code'], JSON.stringify(reply)).toBeUndefined();
    expect(ms).toBeLessThanOrEqual(2_000);
  }, 120_000);
});
