import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, watch, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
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

function deadline(ms: number): { passed: Promise<void>; clear: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // deadline: bounds a wait for a lease file or a kit's answer, so a kit that never takes the lease, or one that rightly never answers, ends the wait
  const passed = new Promise<void>((resolve) => { timer = setTimeout(resolve, ms); });
  return { passed, clear: () => { clearTimeout(timer); } };
}

function startKit(home: string): { pid: number; replied: () => boolean; answered: Promise<void> } {
  const child = spawn(show(), ['run'], { cwd: REPO, env: { ...process.env, HOME: home } });
  started.push(child.pid!);
  let replied = false;
  const answered = new Promise<void>((resolve) => {
    child.stdout.on('data', () => { replied = true; resolve(); });
    child.on('exit', () => { resolve(); });
    child.on('error', () => { resolve(); });
  });
  child.stdin.end(`${JSON.stringify(scenario(scratch('evidence'), [{ call: 'kit', backends: ['gpu'] }]))}\n`);
  return { pid: child.pid!, replied: () => replied, answered };
}

async function msUntilKitTakesFreeLease(): Promise<number> {
  const home = scratch('home');
  const path = join(home, '.cache', 'deepbuild-gpu', 'lease');
  mkdirSync(dirname(path), { recursive: true });
  const exists = (): boolean => statSync(path, { throwIfNoEntry: false }) !== undefined;
  let watcher: ReturnType<typeof watch> | undefined;
  const appeared = new Promise<void>((resolve) => {
    watcher = watch(dirname(path), (_event, name) => { if (String(name) === 'lease' && exists()) resolve(); });
  });
  const from = Date.now();
  startKit(home);
  const limit = deadline(120_000);
  if (!exists()) await Promise.race([appeared, limit.passed]);
  limit.clear();
  watcher?.close();
  expect(exists(), 'a kit takes a free lease within 120 s').toBe(true);
  return Date.now() - from;
}

async function kitForOneSecond(home: string): Promise<{ pid: number; replied: boolean }> {
  const reach = await msUntilKitTakesFreeLease();
  const kit = startKit(home);
  const limit = deadline(reach + 1_000);
  await Promise.race([kit.answered, limit.passed]);
  limit.clear();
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
