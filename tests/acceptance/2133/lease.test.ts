import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { REPO, killIfAlive, scenario, scratch, useShow } from './helpers.ts';

const show = useShow();
const started: number[] = [];
afterEach(() => { killIfAlive(started.splice(0)); });

function leaseFileIn(home: string, content: string): string {
  const dir = join(home, '.cache', 'deepbuild-gpu');
  mkdirSync(dir, { recursive: true });
  const path = join(dir, 'lease');
  writeFileSync(path, content);
  return path;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function startKit(home: string): { pid: number; replied: () => boolean } {
  const child = spawn(show(), ['run'], { cwd: REPO, env: { ...process.env, HOME: home } });
  started.push(child.pid!);
  let replied = false;
  child.stdout.on('data', () => { replied = true; });
  child.stdin.end(`${JSON.stringify(scenario(scratch('evidence'), [{ call: 'kit', backends: ['gpu'] }]))}\n`);
  return { pid: child.pid!, replied: () => replied };
}

async function msUntilKitTakesFreeLease(): Promise<number> {
  const home = scratch('home');
  const path = join(home, '.cache', 'deepbuild-gpu', 'lease');
  const from = Date.now();
  startKit(home);
  while (statSync(path, { throwIfNoEntry: false }) === undefined) {
    expect(Date.now() - from, 'a kit takes a free lease within 120 s').toBeLessThan(120_000);
    await sleep(20);
  }
  return Date.now() - from;
}

async function kitForOneSecond(home: string): Promise<{ pid: number; replied: boolean }> {
  const reach = await msUntilKitTakesFreeLease();
  const kit = startKit(home);
  await sleep(reach + 1_000);
  return { pid: kit.pid, replied: kit.replied() };
}

const deadPid = (): number => spawnSync('/bin/true').pid!;

describe('#2133 the GPU lease has one holder at a time', () => {
  it('an empty lease file is still there, untouched, one second after a gpu kit reached the lease, and the kit has not answered', async () => {
    const home = scratch('home');
    const path = leaseFileIn(home, '');
    const before = statSync(path).ino;
    const kit = await kitForOneSecond(home);
    expect(statSync(path, { throwIfNoEntry: false })?.ino, 'the lease file is the one written before the kit started').toBe(before);
    expect(readFileSync(path, 'utf8'), 'the lease file still holds no PID').toBe('');
    expect(kit.replied, 'the kit has not answered within the second').toBe(false);
  }, 180_000);

  it('planted twin: a lease file naming a dead PID is taken by the kit within one second', async () => {
    const home = scratch('home');
    const path = leaseFileIn(home, String(deadPid()));
    const kit = await kitForOneSecond(home);
    expect(readFileSync(path, 'utf8').trim(), 'the lease file holds the kit\'s PID').toBe(String(kit.pid));
  }, 180_000);
});
