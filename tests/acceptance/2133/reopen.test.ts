import { spawn } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { Serve, killIfAlive, openCall, pidAlive, pidsOf, useShow } from './helpers.ts';

const show = useShow();
const serves: Serve[] = [];
const pids: number[] = [];
afterEach(() => {
  for (const s of serves.splice(0)) s.stop();
  killIfAlive(pids.splice(0));
});

async function allExitedWithinOneSecond(pids: number[]): Promise<void> {
  const watches = pids.map((pid) => spawn('tail', ['-s', '0.05', `--pid=${pid}`, '-f', '/dev/null'], { stdio: 'ignore' }));
  const ended = watches.map((w) => new Promise<void>((resolve) => { w.on('exit', () => resolve()); w.on('error', () => resolve()); }));
  let timer: ReturnType<typeof setTimeout> | undefined;
  // deadline: bounds the wait for every PID from the replies to exit after serve exits, so one that outlives serve ends the wait and is judged alive
  const passed = new Promise<void>((resolve) => { timer = setTimeout(resolve, 1_000); });
  await Promise.race([Promise.all(ended), passed]);
  clearTimeout(timer);
  for (const w of watches) w.kill();
}

async function openTwiceThenClose(second: string): Promise<{ first: Record<string, unknown> | null; again: Record<string, unknown> | null; alive: number[] }> {
  const serve = new Serve(show());
  serves.push(serve);
  expect(await serve.send({})).toEqual({ ok: true });
  const first = await serve.send(openCall('t1'));
  const again = await serve.send(openCall(second));
  const started = [...pidsOf(first), ...pidsOf(again)];
  pids.push(...started);
  serve.child.stdin.end();
  await serve.exited;
  await allExitedWithinOneSecond(started);
  return { first, again, alive: started.filter(pidAlive) };
}

describe('#2133 opening a terminal id that is already open is refused', () => {
  it('a second terminal_open of t1 is refused, and no PID from either reply is alive after serve exits', async () => {
    const { first, again, alive } = await openTwiceThenClose('t1');
    expect(first?.['opened'], JSON.stringify(first)).toBe(true);
    expect(again?.['opened'], `the second reply: ${JSON.stringify(again)}`).toBeUndefined();
    expect(typeof again?.['code'], `the second reply is a refusal: ${JSON.stringify(again)}`).toBe('string');
    expect(alive, 'PIDs still alive after serve exited').toEqual([]);
  }, 120_000);

  it('planted twin: a second terminal_open of another id opens, and both terminals end with serve', async () => {
    const { first, again, alive } = await openTwiceThenClose('t2');
    expect(first?.['opened'], JSON.stringify(first)).toBe(true);
    expect(again?.['opened'], JSON.stringify(again)).toBe(true);
    expect(alive).toEqual([]);
  }, 120_000);
});
