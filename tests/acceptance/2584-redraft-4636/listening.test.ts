import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, expect, it } from 'vitest';
import { HELPER, listening } from '../../../packages/supervisor/src/index.ts';

const C1 = '#2584.ae5eab8b';
const C2 = '#2584.6f1bcc3c';
const REPO = realpathSync(join(import.meta.dirname, '../../..'));
const ANSWERS = 'answers a port nothing listens on as empty and a port this process holds with this process';
const UNREACHED = 'running no lsof whose mount warning could reach it';
const NO_LSOF_ANYWHERE = '(version 1)(allow default)(deny process-exec (regex #"/lsof$"))';

const started: { argv: string[]; child?: ChildProcess }[] = [];
const cp = process.getBuiltinModule('node:child_process');
const prototype = cp.ChildProcess.prototype as ChildProcess & { spawn(options: { file: string; args?: string[] }): unknown };
const asyncSpawn = prototype.spawn;
prototype.spawn = function (this: ChildProcess, options: { file: string; args?: string[] }) {
  started.push({ argv: [options.file, ...(options.args ?? []).slice(1)], child: this });
  return asyncSpawn.call(this, options);
};
for (const name of ['spawnSync', 'execFileSync', 'execSync'] as const) {
  const real = cp[name] as (...args: unknown[]) => unknown;
  (cp as Record<string, unknown>)[name] = (file: string, args?: unknown, ...rest: unknown[]) => {
    started.push({ argv: [file, ...(Array.isArray(args) ? args.map(String) : [])] });
    return real(file, args, ...rest);
  };
}
syncBuiltinESMExports();

const namesLsof = (argv: readonly string[]): boolean => argv.some((word) => word.split(/[\s;&|()`'"]+/).some((token) => basename(token) === 'lsof'));

async function lsofRunDuring<T>(read: () => Promise<T>): Promise<{ answer: T; lsof: string[][] }> {
  const from = started.length;
  const answer = await read();
  return { answer, lsof: started.slice(from).map(({ argv }) => argv).filter(namesLsof) };
}

const runningHelper = (): ChildProcess | undefined => started.findLast(({ argv, child }) => argv[0] === HELPER && argv[1] === 'serve' && child?.exitCode === null && child.signalCode === null)?.child;

const servers: Server[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) await new Promise<void>((done) => server.close(() => done()));
});

async function boundPort(): Promise<{ server: Server; port: number }> {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return { server, port: (server.address() as { port: number }).port };
}

async function freePort(): Promise<number> {
  const { server, port } = await boundPort();
  await new Promise<void>((done) => server.close(() => done()));
  return port;
}

async function heldPort(): Promise<number> {
  const { server, port } = await boundPort();
  servers.push(server);
  return port;
}

it(`${C1} listening ${ANSWERS}, ${UNREACHED}`, async () => {
  const free = await freePort();
  const held = await heldPort();
  const read = await lsofRunDuring(async () => ({ free: await listening(free), held: await listening(held) }));
  expect(read).toEqual({ answer: { free: { pids: [], empty: true }, held: { pids: [process.pid], empty: false } }, lsof: [] });
});

it(`${C1} under a macOS sandbox that refuses to exec lsof anywhere in the process tree, listening still ${ANSWERS}`, async (ctx) => {
  if (process.platform !== 'darwin') return ctx.skip(`INCONCLUSIVE: the whole-tree exec refusal is sandbox-exec's, which ${process.platform} has not; the in-process lsof check above still ran`);
  const dir = mkdtempSync(join(tmpdir(), 'deep-2584-redraft-'));
  try {
    const report = join(dir, 'report.json');
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST')));
    const exit = await new Promise<number | null>((done) => {
      const child = spawn('/usr/bin/sandbox-exec', ['-p', NO_LSOF_ANYWHERE, process.execPath, join(REPO, 'node_modules/vitest/vitest.mjs'), 'run', 'tests/acceptance/2584-redraft-4636/listening.test.ts', '-t', UNREACHED, '--reporter=json', `--outputFile.json=${report}`], { cwd: REPO, env, stdio: 'ignore' });
      child.on('exit', (code) => done(code));
    });
    expect(existsSync(report), `the sandboxed run wrote no report (exit ${exit})`).toBe(true);
    const results = (JSON.parse(readFileSync(report, 'utf8')) as { testResults: { assertionResults: { status: string; failureMessages: string[] }[] }[] }).testResults.flatMap((file) => file.assertionResults);
    const ran = results.filter((test) => test.status !== 'skipped' && test.status !== 'pending');
    expect(ran.map((test) => test.failureMessages[0]?.split('\n')[0] ?? test.status)).toEqual(['passed']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 300_000);

it(`${C2} a listening read the supervisor's helper answers with an error, for a port past 65535, rejects`, async () => {
  await expect(listening(65536)).rejects.toThrow();
});

it(`${C2} a listening read whose supervisor helper is gone before it answers rejects`, async () => {
  const port = await freePort();
  await listening(port);
  const helper = runningHelper();
  expect(helper, 'listening asked no running supervisor helper').toBeDefined();
  const pid = helper!.pid!;
  process.kill(pid, 'SIGSTOP');
  let asked: Promise<unknown> = Promise.resolve();
  try {
    asked = listening(port);
    asked.catch(() => undefined);
    await sleep(200);
  } finally {
    process.kill(pid, 'SIGKILL');
  }
  await expect(asked).rejects.toThrow();
});
