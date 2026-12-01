import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openAsks } from '@deepbuild/asks';
import { openRecord, type Event } from '@deepbuild/record';
import { HELPER, openSupervisor, type Exit } from '@deepbuild/supervisor';
import { afterEach, expect, test } from 'vitest';

const RACE = '#2127.8a497e6d';
const X32 = '#2127.30ea8fe8';
const LISTEN = '#2127.50cd37a3';
const TIMEOUT = 120_000;
const BWRAP = '/usr/bin/bwrap';
const here = fileURLToPath(new URL('.', import.meta.url));
const PROBE = join(here, 'probe.c');
const TOKEN = Buffer.from('deep-2127-sentinel\n');

interface Try { op: string; ok: boolean; errno: string; ret: number }

const dirs: string[] = [];
const servers: net.Server[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise<void>((done) => s.close(() => done()))));
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/deep-2127-'));
  dirs.push(dir);
  return dir;
}

function blockedHere(id: string, needsX64 = false): string | null {
  if (process.platform !== 'linux') return `BLOCKED: ${id} needs Linux with real bubblewrap and the built helper; this machine is ${process.platform}`;
  if (needsX64 && process.arch !== 'x64') return `BLOCKED: ${id} needs x86_64 Linux for the x32 ABI; this machine's arch is ${process.arch}`;
  if (!existsSync(BWRAP)) return `BLOCKED: ${id} needs bubblewrap at ${BWRAP}; this machine has none`;
  if (!existsSync(HELPER)) return `BLOCKED: ${id} needs the supervisor's built helper at ${HELPER}; build it with npm run build -w packages/supervisor`;
  if (!existsSync(PROBE)) return `BLOCKED: ${id} needs its probe source at ${PROBE}`;
  return null;
}

function compileProbe(dir: string, id: string): string {
  const bin = join(dir, 'probe');
  try {
    execFileSync('cc', ['-O2', '-pthread', '-o', bin, PROBE], { stdio: 'pipe' });
  } catch (error) {
    throw Error(`BLOCKED: ${id} needs a C compiler as cc to build probe.c: ${(error as Error).message.split('\n')[0]}`);
  }
  if (!existsSync(bin)) throw Error(`BLOCKED: ${id} compiled probe.c but produced no binary at ${bin}`);
  return bin;
}

function readLines(path: string): Try[] {
  try {
    return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Try);
  } catch {
    return [];
  }
}

async function open(dir: string) {
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  return { record, sup };
}

async function deniedFor(record: Awaited<ReturnType<typeof openRecord>>, run: string): Promise<string[]> {
  const events = (await record.read({ after: 0, limit: 100_000 })) as Event[];
  return events
    .filter((e) => e.kind === 'sandbox.denied' && (e.data as { run: string }).run === run)
    .map((e) => (e.data as { operation: string }).operation);
}

test(`${RACE} the Linux sandbox connects a netlink address on its own socket, so a thread swapping it reaches no stranger`, async () => {
  const blocked = blockedHere(RACE);
  if (blocked) throw Error(blocked);
  const dir = tempDir();
  const out = join(dir, 'out');
  mkdirSync(out);
  const bin = compileProbe(dir, RACE);

  let seen = 0;
  let strangerSaw!: () => void;
  const sentinelAccepted = new Promise<void>((resolve) => { strangerSaw = resolve; });
  const stranger = net.createServer((sock) => {
    seen++;
    sock.on('error', () => undefined).resume();
    sock.once('data', (buf: Buffer) => { if (buf.includes(TOKEN)) strangerSaw(); });
  });
  servers.push(stranger);
  await new Promise<void>((done) => stranger.listen(0, '127.0.0.1', () => done()));
  const port = (stranger.address() as net.AddressInfo).port;

  const { record, sup } = await open(dir);
  try {
    await sup.start({ run: 'run:RACE', argv: [bin, 'race', join(out, 'tries.json'), String(port)], cwd: dir, grant: { read: [dir], write: [out] } });
    await sup.wait('run:RACE');
    const tries = readLines(join(out, 'tries.json'));
    expect(tries.find((t) => t.op === 'race'), `the race probe never reached its connect loop: ${JSON.stringify(tries)}`).toBeTruthy();

    const sentinel = net.connect(port, '127.0.0.1');
    sentinel.on('error', () => undefined);
    await once(sentinel, 'connect');
    sentinel.write(TOKEN);
    await sentinelAccepted;
    sentinel.destroy();

    expect(seen - 1, 'a swapped address reached the suite\'s stranger listener through the netlink CONTINUE').toBe(0);
  } finally {
    await sup.close();
    await record.close();
  }
}, TIMEOUT);

test(`${X32} the Linux sandbox's seccomp filter kills an x32 syscall on x86_64`, async () => {
  const blocked = blockedHere(X32, true);
  if (blocked) throw Error(blocked);
  const dir = tempDir();
  const out = join(dir, 'out');
  mkdirSync(out);
  const bin = compileProbe(dir, X32);

  const { record, sup } = await open(dir);
  try {
    await sup.start({ run: 'run:X32', argv: [bin, 'x32', join(out, 'tries.json')], cwd: dir, grant: { read: [dir], write: [out] } });
    const exit: Exit = await sup.wait('run:X32');
    expect(exit.signal, `the x32 call was not stopped by SIGSYS; the probe reported ${JSON.stringify(readLines(join(out, 'tries.json')))} and exited ${exit.code}`).toBe('SIGSYS');
  } finally {
    await sup.close();
    await record.close();
  }
}, TIMEOUT);

test(`${LISTEN} a run on Linux with no listen grant is refused when it listens on an unbound socket, and the refusal names network-bind`, async () => {
  const blocked = blockedHere(LISTEN);
  if (blocked) throw Error(blocked);
  const dir = tempDir();
  const out = join(dir, 'out');
  mkdirSync(out);
  const bin = compileProbe(dir, LISTEN);

  const { record, sup } = await open(dir);
  try {
    await sup.start({ run: 'run:LISTEN', argv: [bin, 'listen', join(out, 'tries.json')], cwd: dir, grant: { read: [dir], write: [out] } });
    await sup.wait('run:LISTEN');
    const tries = readLines(join(out, 'tries.json'));
    const got = tries.find((t) => t.op === 'listen');
    expect(got, `the listen probe never reached its listen call: ${JSON.stringify(tries)}`).toBeTruthy();
    expect(got!.ok, 'listen on an unbound TCP socket with no listen grant returned success').toBe(false);
    expect(got!.errno, 'the refused listen fails with EACCES').toBe('EACCES');
    expect(await deniedFor(record, 'run:LISTEN'), 'a sandbox.denied names network-bind for the refused listen').toContain('network-bind');
  } finally {
    await sup.close();
    await record.close();
  }
}, TIMEOUT);
