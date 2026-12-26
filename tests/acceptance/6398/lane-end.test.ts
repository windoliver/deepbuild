import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { expect, it, onTestFinished } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const FIXTURE = 'parity/io/import-settings.scene';
const LANE_REACHES_ITS_END_WITHIN = 300_000;
const LANE_EXITS_WITHIN = 60_000;
const TEST_LIMIT = 420_000;

const IMPORTED = {
  nodes: [{ node: 0, parent: null }, { node: 1, parent: 0 }, { node: 2, parent: 1 }, { node: 3, parent: 0 }, { node: 4, parent: 0 }, { node: 5, parent: 4 }],
  meshes: [3, 5],
  skins: [{ joints: [1, 2] }],
  clips: [{ name: 'wave' }],
  bodies: [{ node: 4, type: 'dynamic' }],
  shapes: [{ node: 4, kind: 'box', size: [1, 0.5, 2] }],
};

interface Told { pid?: number; asked?: string; toldToEnd?: boolean }
interface LaneEnd { asked: string[]; toldToEnd: boolean; exited: boolean; stubAliveAtExit: boolean | null; stdout: string; stderr: string }

function alive(pid: number): boolean {
  const stat = (spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout ?? '').trim();
  return stat !== '' && !stat.startsWith('Z');
}

function within(ms: number, event: Promise<void>): Promise<boolean> {
  return new Promise((done) => {
    const timer = setTimeout(() => done(false), ms); // deadline: a lane that never gets there reads false, which the test's own assertion fails on
    void event.then(() => { clearTimeout(timer); done(true); });
  });
}

function requireDeepShow(): void {
  const target = process.env['CARGO_TARGET_DIR'] ?? 'target';
  if (!existsSync(resolve(REPO, target, 'debug', 'deep-show'))) throw Error('BLOCKED: the import lane finds no debug deep-show in the target folder; build it with cargo build --locked -p deep-show --bin deep-show; this is not a pass');
}

async function runLaneWithStub(profile: 'godot' | 'blender'): Promise<LaneEnd> {
  requireDeepShow();
  const world = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6398-')));
  onTestFinished(() => rmSync(world, { recursive: true, force: true }));

  const seen: LaneEnd = { asked: [], toldToEnd: false, exited: false, stubAliveAtExit: null, stdout: '', stderr: '' };
  let stubPid: number | null = null;
  let markTold = (): void => {};
  const told = new Promise<void>((done) => { markTold = done; });
  const listener = createServer((socket) => {
    socket.on('error', () => {});
    createInterface({ input: socket }).on('line', (line) => {
      const message = JSON.parse(line) as Told;
      if (message.pid !== undefined) stubPid = message.pid;
      if (message.asked !== undefined) seen.asked.push(message.asked);
      if (message.toldToEnd) { seen.toldToEnd = true; markTold(); }
    });
  });
  onTestFinished(() => { listener.close(); });
  await new Promise<void>((done) => { listener.listen(0, '127.0.0.1', done); });

  const stub = join(world, 'stub');
  cpSync(join(HERE, 'stub'), stub, { recursive: true });
  writeFileSync(join(stub, 'port'), String((listener.address() as AddressInfo).port));
  writeFileSync(join(stub, 'imported.json'), JSON.stringify(IMPORTED));
  const importer = join(stub, 'stub-importer');
  writeFileSync(importer, `#!/bin/sh\nexec '${process.execPath}' '${join(stub, 'importer.mjs')}'\n`);
  chmodSync(importer, 0o755);

  const gltf = join(world, 'import-settings.json');
  copyFileSync(join(REPO, 'parity', 'io', 'import-settings.json'), gltf);
  copyFileSync(join(REPO, 'parity', 'io', 'import-settings.import.json'), join(world, 'import-settings.import.json'));
  const suite = join(world, 'suite.json');
  writeFileSync(suite, JSON.stringify({
    lanes: { import: { runner: ['node', 'scripts/import-lane.mjs'], importer } },
    fixtures: [{ name: FIXTURE, lanes: ['import'], backends: [], owner: 'you', profile, gltf, comparisons: ['counts'], twins: [] }],
    waivers: [], expected_failures: [],
  }));
  const store = join(world, 'store');
  mkdirSync(store);
  const request = { lane: 'import', fixture: FIXTURE, twin: null, suite, store, commit: 'a'.repeat(40), planted: null, base: null };

  const lane = spawn(process.execPath, [join(REPO, 'scripts', 'import-lane.mjs')], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, DEEP_PRIVATE_RUNNER: stub } });
  onTestFinished(() => {
    if (lane.exitCode === null && lane.signalCode === null) lane.kill('SIGKILL');
    if (stubPid !== null && alive(stubPid)) process.kill(stubPid, 'SIGKILL');
  });
  lane.stdout.setEncoding('utf8').on('data', (text: string) => { seen.stdout += text; });
  lane.stderr.setEncoding('utf8').on('data', (text: string) => { seen.stderr += text; });
  const exited = new Promise<void>((done) => {
    lane.on('close', () => {
      seen.stubAliveAtExit = stubPid === null ? null : alive(stubPid);
      done();
    });
  });
  lane.stdin.end(`${JSON.stringify(request)}\n`);

  await within(LANE_REACHES_ITS_END_WITHIN, Promise.race([told, exited]));
  if (seen.toldToEnd) seen.exited = await within(LANE_EXITS_WITHIN, exited);
  return seen;
}

function expectLaneEndedWithItsAnswer(end: LaneEnd, told: string): void {
  const said = `the stub was asked ${JSON.stringify(end.asked)}; the lane said: ${end.stdout.slice(-2000)} ${end.stderr.slice(-2000)}`;
  expect(end.asked, `the stub answered the import; ${said}`).toContain('import');
  expect(end.toldToEnd, `the lane ${told}; ${said}`).toBe(true);
  expect(end.exited, `the lane exits within ${LANE_EXITS_WITHIN / 1000} s once it ${told}; ${said}`).toBe(true);
  const answers = end.stdout.split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line) as { verdict: string; reason: string | null });
  expect(answers.map(({ verdict, reason }) => ({ verdict, reason })), `the lane prints the answer it had read; ${said}`).toEqual([{ verdict: 'PASS', reason: null }]);
  expect(end.stubAliveAtExit, "the stub's process has ended when the lane exits").toBe(false);
}

it('#6398.d3349a90 an importer that answers every request and stays alive after its input closes does not hold the lane, which exits within 60 s with its answer and the importer ended', async () => {
  expectLaneEndedWithItsAnswer(await runLaneWithStub('godot'), "closed the importer's input");
}, TEST_LIMIT); // deadline: the test's own limit, above the lane's bounds, so a held lane fails at an assertion

it('#6398.090d9b6f a private runner that ignores the signal to stop does not hold the lane, which exits within 60 s with its answer and the runner ended', async () => {
  expectLaneEndedWithItsAnswer(await runLaneWithStub('blender'), 'signalled the private runner to stop');
}, TEST_LIMIT); // deadline: the test's own limit, above the lane's bounds, so a held lane fails at an assertion
