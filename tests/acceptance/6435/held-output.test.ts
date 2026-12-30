import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { expect, it, onTestFinished } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const DEEP_SHOW = 'target/debug/deep-show';
const FIXTURE = 'parity/io/import-settings.scene';
const EXITS_AFTER_FIXTURE_WITHIN = 180_000;
const RUNNER_EXITS_WITHIN = 300_000;
const EXITS_AFTER_RUNNER_WITHIN = 60_000;
const TEST_LIMIT = 420_000;

interface Told { pid?: number; left?: boolean; holdsOutput?: boolean; asked?: string; runnerExited?: boolean }
interface Answer { verdict: string; reason: string | null }
interface Lane { exited: Promise<void>; runnerExited: Promise<void>; asked: string[]; leftHoldsOutput: () => boolean; said: () => string; answers: () => Answer[] }

function running(pid: number): boolean {
  const stat = (spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout ?? '').trim();
  return stat !== '' && !stat.startsWith('Z');
}

function endByPid(pid: number): void {
  if (pid > 0 && running(pid)) process.kill(pid, 'SIGKILL');
}

function within(ms: number, event: Promise<void>): Promise<boolean> {
  return new Promise((done) => {
    const timer = setTimeout(() => done(false), ms); // deadline: a lane that never gets there reads false, which the test's own assertion fails on
    void event.then(() => { clearTimeout(timer); done(true); });
  });
}

function requireSituation(real: boolean, situation: string, lane: Lane): void {
  if (!real) throw Error(`BLOCKED: ${situation} did not happen, so this run says nothing about the lane; ${lane.said()}`);
}

async function giveLaneTheFixture(served: { profile?: 'blender' }): Promise<Lane> {
  if (!existsSync(join(REPO, DEEP_SHOW))) throw Error(`BLOCKED: the import lane finds no ${DEEP_SHOW} in this checkout; this is not a pass`);
  const world = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6435-')));
  const connected = new Map<Socket, number>();
  const asked: string[] = [];
  let lane: ChildProcess | null = null;
  let left: number | null = null;
  let stdout = '';
  let stderr = '';
  let markRunnerExited = (): void => {};
  const runnerExited = new Promise<void>((done) => { markRunnerExited = done; });
  const listener = createServer((socket) => {
    connected.set(socket, 0);
    socket.on('error', () => {});
    socket.on('close', () => { connected.delete(socket); });
    createInterface({ input: socket }).on('line', (line) => {
      const told = JSON.parse(line) as Told;
      if (told.pid !== undefined) connected.set(socket, told.pid);
      if (told.left && told.holdsOutput && told.pid !== undefined) left = told.pid;
      if (told.asked !== undefined) asked.push(told.asked);
      if (told.runnerExited) markRunnerExited();
    });
  });
  onTestFinished(() => {
    if (lane && lane.exitCode === null && lane.signalCode === null) lane.kill('SIGKILL');
    for (const [socket, pid] of [...connected]) {
      endByPid(pid);
      socket.destroy();
    }
    listener.close();
    rmSync(world, { recursive: true, force: true });
  });
  await new Promise<void>((done) => { listener.listen(0, '127.0.0.1', done); });

  const importer = join(world, 'stub-importer');
  writeFileSync(importer, `#!/bin/sh\nexec '${process.execPath}' '${join(HERE, 'stub', 'importer.mjs')}'\n`);
  chmodSync(importer, 0o755);
  const gltf = join(world, 'import-settings.json');
  copyFileSync(join(REPO, 'parity', 'io', 'import-settings.json'), gltf);
  copyFileSync(join(REPO, 'parity', 'io', 'import-settings.import.json'), join(world, 'import-settings.import.json'));
  const suite = join(world, 'suite.json');
  writeFileSync(suite, JSON.stringify({
    lanes: { import: { runner: ['node', 'scripts/import-lane.mjs'], importer } },
    fixtures: [{ name: FIXTURE, lanes: ['import'], backends: [], owner: 'you', ...served, gltf, comparisons: ['counts'], twins: [] }],
    waivers: [], expected_failures: [],
  }));
  const store = join(world, 'store');
  mkdirSync(store);
  const request = { lane: 'import', fixture: FIXTURE, twin: null, suite, store, commit: 'a'.repeat(40), planted: null, base: null };

  const started = spawn(process.execPath, [join(REPO, 'scripts', 'import-lane.mjs')], {
    cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, CARGO_TARGET_DIR: join(REPO, 'target'), DEEP_PRIVATE_RUNNER: join(HERE, 'stub'), STUB_TELLS_PORT: String((listener.address() as AddressInfo).port) },
  });
  lane = started;
  started.stdout.setEncoding('utf8').on('data', (text: string) => { stdout += text; });
  started.stderr.setEncoding('utf8').on('data', (text: string) => { stderr += text; });
  started.stdin.on('error', () => {});
  const exited = new Promise<void>((done) => { started.on('close', () => { done(); }); });
  started.stdin.end(`${JSON.stringify(request)}\n`);

  return {
    exited, runnerExited, asked,
    leftHoldsOutput: () => left !== null && running(left),
    said: () => `the stub was asked ${JSON.stringify(asked)}; the lane said: ${stdout.slice(-2000)} ${stderr.slice(-2000)}`,
    answers: () => stdout.split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line) as Answer),
  };
}

it("#6435.e9f71284 an importer that leaves a live process on its output and then stops answering does not hold the lane, which exits within 180 s of being given the fixture and answers BLOCKED, saying the importer didn't answer within 120 s", async () => {
  const lane = await giveLaneTheFixture({});
  const exited = await within(EXITS_AFTER_FIXTURE_WITHIN, lane.exited);

  requireSituation(lane.asked.includes('import'), "the lane's import request to the stub importer", lane);
  requireSituation(lane.leftHoldsOutput(), "a live process left on the stub importer's output", lane);
  expect(exited, `the lane exits within ${EXITS_AFTER_FIXTURE_WITHIN / 1000} s of being given the fixture; ${lane.said()}`).toBe(true);
  expect(lane.answers().map(({ verdict }) => verdict), `the lane's one answer is BLOCKED; ${lane.said()}`).toEqual(['BLOCKED']);
  expect(lane.answers()[0]?.reason, 'the answer says the importer did not answer within 120 s').toMatch(/didn't answer(?: \S+)? within 120 s/);
}, TEST_LIMIT); // deadline: the test's own limit, above the lane's bound, so a held lane fails at an assertion

it("#6435.c8e2276a a private runner that lists its tools and exits, leaving a live process on its output, does not hold the lane, which prints its answer for the fixture and exits within 60 s of the runner's exit", async () => {
  const lane = await giveLaneTheFixture({ profile: 'blender' });
  const runnerExited = await within(RUNNER_EXITS_WITHIN, lane.runnerExited);
  const exited = runnerExited && await within(EXITS_AFTER_RUNNER_WITHIN, lane.exited);

  requireSituation(runnerExited && lane.asked.includes('/report'), "the stub private runner's exit after it listed its tools", lane);
  requireSituation(lane.leftHoldsOutput(), "a live process left on the stub private runner's output", lane);
  expect(exited, `the lane exits within ${EXITS_AFTER_RUNNER_WITHIN / 1000} s of the runner's exit; ${lane.said()}`).toBe(true);
  expect(lane.answers().map(({ verdict }) => verdict), `the lane prints one answer for the fixture, which no import backs; ${lane.said()}`).toEqual(['BLOCKED']);
  expect(lane.answers()[0]?.reason, 'the answer is about the tool the runner listed before it exited').toContain('importer_failed: blender-import@5.3.0');
}, TEST_LIMIT); // deadline: the test's own limit, above the lane's bounds, so a held lane fails at an assertion
