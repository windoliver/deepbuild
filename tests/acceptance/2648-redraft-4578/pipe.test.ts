import { existsSync, lstatSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { afterAll, describe, expect, it } from 'vitest';
import { AC4, cleanup, envOf, FIXTURES, makeWorld, NODE, own, REPO, running, sleep, startHub, stopHub, type Hub, type World } from '../2648/helpers.ts';
import { tokensAcross } from '../1016-redraft-4578/pipes.ts';

afterAll(cleanup, 120_000);

const PLANT = 'refills-while-running';
const CORES = 5;
const FULL = CORES - 1;
const TAKE = 2;
const QUIET_MS = 60_000;

const mtime = (pipe: string): bigint => statSync(pipe, { bigint: true }).mtimeNs;

async function judgePoolPipe(plant?: string): Promise<void> {
  const w: World = makeWorld();
  const pressure = join(w.tmp, 'pressure');
  writeFileSync(pressure, 'normal\n');
  const env = { DEEP_HUB_TEST_CORES: String(CORES), DEEP_TEST_MEMORY_PRESSURE_FILE: pressure };
  const hub: Hub = await startHub(w, { ...(plant ? { plant } : {}), env });
  const held = join(w.tmp, 'held');
  const go = join(w.tmp, 'go');
  try {
    const pool = join(w.root, 'jobserver');
    if (!existsSync(pool) || !lstatSync(pool).isFIFO()) throw Error(`BLOCKED: the hub's job pool has no named pipe at ${pool}`);
    let [start] = tokensAcross([pool]);
    for (const deadline = Date.now() + 5000; start !== FULL && Date.now() < deadline; [start] = tokensAcross([pool])) await sleep(250);
    if (start !== FULL) throw Error(`BLOCKED: a pool on ${CORES} cores holds ${FULL} tokens before any lease; its pipe held ${start}`);

    const lease = spawn(NODE, [join(REPO, 'packages/cli/dist/main.js'), 'lease', '--', NODE, join(FIXTURES, 'holder.mjs')], {
      cwd: w.tmp, env: envOf(w, { ...env, DH2648_TAKE: String(TAKE), DH2648_HELD: held, DH2648_GO: go }), stdio: ['ignore', 'ignore', 'pipe'],
    });
    own(lease);
    let leaseErr = '';
    lease.stderr.setEncoding('utf8').on('data', (d: string) => (leaseErr += d));
    const ended = new Promise<number | null>((resolve) => lease.on('exit', (code) => resolve(code)));
    for (const deadline = Date.now() + 60_000; !existsSync(held) && Date.now() < deadline;) await sleep(50);
    const holder = existsSync(held) ? (JSON.parse(readFileSync(held, 'utf8')) as { pipe?: string; held?: number; error?: string }) : undefined;
    if (holder?.held !== TAKE || !holder.pipe) throw Error(`BLOCKED: the leased build must join a jobserver and take ${TAKE} tokens: ${JSON.stringify(holder ?? 'it never said')}; deep lease said ${leaseErr.slice(-800)}`);
    const buildPipe = holder.pipe;

    const ranFrom = Date.now();
    const reads: string[] = [];
    for (let sample = 1; sample <= 12; sample++) {
      const [inPool, inOwn] = tokensAcross([pool, buildPipe]);
      const out = inPool! + inOwn! + TAKE;
      reads.push(`pool ${inPool} + build's pipe ${inOwn}`);
      if (out > FULL) throw Error(`AC4 ${AC4}: while the leased build ran, holding ${TAKE} tokens, sample ${sample} (+${((Date.now() - ranFrom) / 1000).toFixed(2)} s) read ${inPool} tokens in the pool's pipe and ${inOwn} in the build's own, ${out} in all, more than the pool's ${FULL}: the hub added tokens while a leased command ran`);
      await sleep(250);
    }
    if (buildPipe === pool) throw Error(`AC4 ${AC4}: the leased build was given the job pool's pipe ${pool} itself; each build gets a make jobserver of its own, lent tokens from the pool (#4578)`);

    writeFileSync(go, '');
    const code = await Promise.race([ended, sleep(60_000).then(() => 'hung' as const)]);
    if (code !== 0) throw Error(`BLOCKED: deep lease of the build must end 0 once it is let go: ${String(code)}; it said ${leaseErr.slice(-800)}`);
    const [after] = tokensAcross([pool]);
    if (after !== FULL) throw Error(`AC4 ${AC4}: just after the one leased command ended, the job pool's pipe ${pool} held ${after} tokens, not its full count of ${FULL}`);

    const quiet = Date.now();
    let last = mtime(pool);
    const writes: number[] = [];
    while (Date.now() - quiet < QUIET_MS) {
      await sleep(250);
      const now = mtime(pool);
      if (now !== last) writes.push(Date.now() - quiet);
      last = now;
    }
    if (!running(hub.child)) throw Error(`BLOCKED: the hub ended during the ${QUIET_MS / 1000} s with nothing leased: ${hub.stderr().slice(-800)}`);
    if (writes.length) throw Error(`AC4 ${AC4}: with no leased command running for ${QUIET_MS / 1000} s, something wrote to the job pool's pipe: its modification time moved ${writes.length} times, first ${(writes[0]! / 1000).toFixed(2)} s after the command ended, last ${(writes.at(-1)! / 1000).toFixed(2)} s after`);
    console.log(`AC4 reading: the pool's pipe held ${start} tokens before the lease; the build joined its own pipe ${buildPipe}; while it ran, holding ${TAKE}: ${reads.join(', ')}; the pool's pipe held ${after} once it ended, and nothing wrote to it for ${QUIET_MS / 1000} s`);
  } finally {
    if (!existsSync(go)) writeFileSync(go, '');
    await stopHub(hub);
  }
}

describe(`AC4 ${AC4} the job pool's pipe holds its full count when the last leased command ends, each build on a pipe of its own, and nothing writes to it with none running (blind redraft for #4578)`, () => {
  it(`AC4 ${AC4} the pool's pipe holds its full count at once after the one leased command ends, and nothing writes to it for the next 60 s`, async () => {
    await judgePoolPipe();
  }, 600_000);

  it(`AC4 ${AC4} the planted ${PLANT} still fails, naming the sample read while the leased command ran`, async () => {
    let failure: string | undefined;
    try {
      await judgePoolPipe(PLANT);
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    expect(failure, `the planted ${PLANT} must fail AC4's readings`).toBeDefined();
    console.log(`AC4 on the planted ${PLANT}: ${failure}`);
    expect(failure!, `the planted ${PLANT} fails while the leased build runs, naming the sample`).toMatch(/while the leased build ran.*sample \d+/);
  }, 600_000);
});
