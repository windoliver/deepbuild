import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { listening } from '../../../packages/supervisor/src/index.ts';
import { REPO, namesProgram, spawnsDuring, withoutGit } from './spawns.ts';

const B3 = 'B3 #4636.824c478a';
const UNDER_DENY = process.env.DEEP_4636_UNDER_DENY === '1';
const lsofAmong = (spawned: readonly string[][]): string[][] => spawned.filter((argv) => namesProgram(argv, ['lsof']));

async function listenOnLoopback(): Promise<{ server: Server; port: number }> {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return { server, port: (server.address() as { port: number }).port };
}
const closed = (server: Server): Promise<void> => new Promise((done) => server.close(() => done()));

describe(`${B3} listening(port) through the supervisor helper`, () => {
  it(`${B3} listening answers a port this process listens on with its pid and a port nothing listens on as empty, spawning no lsof`, async () => {
    const taken = await listenOnLoopback();
    const freed = await listenOnLoopback();
    await closed(freed.server);
    try {
      const read = await spawnsDuring(async () => [await listening(taken.port), await listening(freed.port)]);
      expect(lsofAmong(read.spawned)).toEqual([]);
      expect(read.settled).toEqual({ status: 'fulfilled', value: [{ pids: [process.pid], empty: false }, { pids: [], empty: true }] });
    } finally {
      await closed(taken.server);
    }
  });

  it(`${B3} listening on port 65536, which the helper answers with ERR, rejects, spawning no lsof`, async () => {
    const read = await spawnsDuring(() => listening(65536));
    expect(lsofAmong(read.spawned)).toEqual([]);
    expect(read.settled.status).toBe('rejected');
  });
});

const DENY = '(version 1)(allow default)(deny process-exec (literal "/usr/sbin/lsof") (literal "/usr/bin/lsof"))';

describe.skipIf(UNDER_DENY)(`${B3} no process listening starts runs lsof`, () => {
  it(`${B3} under a macOS sandbox that refuses to exec lsof to the whole process tree, both listening checks above still pass`, async (ctx) => {
    if (process.platform !== 'darwin') return ctx.skip(`INCONCLUSIVE: the whole-tree exec refusal is sandbox-exec's, which ${process.platform} has not; the in-process spawn check above still ran`);
    const dir = mkdtempSync(join(tmpdir(), 'deep-4636-deny-'));
    try {
      const report = join(dir, 'report.json');
      const env = { ...Object.fromEntries(Object.entries(withoutGit()).filter(([name]) => !name.startsWith('VITEST'))), DEEP_4636_UNDER_DENY: '1' };
      const exit = await new Promise<number | null>((done) => {
        const child = spawn('/usr/bin/sandbox-exec', ['-p', DENY, process.execPath, join(REPO, 'node_modules/vitest/vitest.mjs'), 'run', 'tests/acceptance/4636/listening.test.ts', '-t', 'spawning no lsof', '--reporter=json', `--outputFile.json=${report}`], { cwd: REPO, env, stdio: 'ignore' });
        child.on('exit', (code) => done(code));
      });
      expect(existsSync(report), `the denied run wrote no report (exit ${exit})`).toBe(true);
      const results = (JSON.parse(readFileSync(report, 'utf8')) as { testResults: { assertionResults: { title: string; status: string; failureMessages: string[] }[] }[] }).testResults.flatMap((file) => file.assertionResults);
      const ran = results.filter((test) => test.status !== 'skipped' && test.status !== 'pending');
      expect(ran.length, 'the denied run ran both listening checks').toBe(2);
      expect(ran.filter((test) => test.status !== 'passed').map((test) => `${test.title}: ${(test.failureMessages[0] ?? '').split('\n')[0]}`)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 300_000);
});
