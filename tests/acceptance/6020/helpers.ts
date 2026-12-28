import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, utimesSync, watch } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openEvidenceStore, type EvidenceStore } from '../../../packages/evidence/src/index.ts';
import { openExtensionHost, openTrust, packageDigest, type ExtensionHost } from '../../../packages/extension-host/src/index.ts';
import { openRecord, ulid, type RecordStore } from '../../../packages/record/src/index.ts';
import { openSupervisor, type Supervisor } from '../../../packages/supervisor/src/index.ts';
import { REPO, placeEngine, removeTempFolders, tempFolder } from '../5965/engine.ts';
import { PRESET, sha256, smallProject, writeFiles } from '../5965/projects.ts';

const PACKAGE = join(REPO, 'packages', 'checks', 'game-project');
const ID = 'deepbuild/game-project';
const KIND = 'game.build';
const DEADLINE = 600_000;
const DAY = 86_400_000;
const PAST_ANY_AGE = 3650 * DAY;
const SWEPT_WITHIN = 180_000;
const CORE = { writer: 'core', actor: 'you', scope: 'you' };
export const FORGE_REPO = 'acme/crates';
export const TIMEOUT = 1_100_000;

const closing: { close(): Promise<void> }[] = [];
afterAll(async () => {
  for (const open of closing.splice(0).reverse()) await open.close();
  removeTempFolders();
}, 120_000);

export interface World { home: string; builds: string; host: ExtensionHost; record: RecordStore; evidence: EvidenceStore; supervisor: Supervisor }

export async function openWorld(): Promise<World> {
  const home = tempFolder('home');
  process.env['HOME'] = home;
  if (homedir() !== home) throw Error('BLOCKED: this worker\'s HOME doesn\'t reach os.homedir(); run the suite in the forks pool');
  placeEngine(home);
  const deep = join(home, '.deepbuild');
  mkdirSync(deep, { recursive: true });
  const dir = tempFolder('hub');
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  closing.push(record, supervisor);
  const evidence = await openEvidenceStore({ root: join(dir, 'evidence'), now: Date.now });
  expect(existsSync(join(PACKAGE, 'deepbuild.json')), `the release package ${ID} is in packages/checks/game-project/`).toBe(true);
  const { version } = JSON.parse(readFileSync(join(PACKAGE, 'deepbuild.json'), 'utf8')) as { version: string };
  const host = await openExtensionHost({
    record, asks, supervisor, now: Date.now, home: deep,
    trust: await openTrust({ record, now: Date.now }),
    evidence,
    release: [{ id: ID, version, digest: packageDigest(PACKAGE) }],
  });
  closing.push(host);
  await host.ready();
  const installed = await host.install({ from: PACKAGE, builtBy: null });
  expect((await host.check(installed)).reasons, `${ID} passes its conformance`).toEqual([]);
  const load = await host.load(installed);
  expect(load.status === 'loaded' && load.place, `${ID} loads in the hub: ${JSON.stringify(load)}`).toBe('hub');
  return { home, builds: join(deep, 'builds'), host, record, evidence, supervisor };
}

export interface State { project: string; n: number }
export const CRATES = 'crates';
export const BARRELS = 'barrels';

export function checkoutOf(state: State): string {
  const checkout = tempFolder('checkout');
  const files = smallProject();
  const script = String(files['main.gd']);
  const changed = script.replace('const LABEL := "crate"', `const LABEL := "crate ${state.n}"`);
  if (changed === script) throw Error('BLOCKED: the 5965 suite\'s small project no longer holds the line const LABEL := "crate" that each state changes');
  writeFiles(checkout, { 'README.md': 'Crates and barrels.\n' });
  writeFiles(join(checkout, state.project), { ...files, 'main.gd': changed });
  return checkout;
}

export interface Receipt { project: string; preset: string; package: { sha256: string; bytes: number } | null }
export interface Built { state: State; line: string; receipt: Receipt; file: string }

export async function build(world: World, state: State): Promise<Built> {
  const spec = { kind: KIND, runner: ID, inputs: [], depth: 'job', oracle: 'code' as const, contract: null, build: { project: state.project, preset: PRESET } };
  const { verdict, cause, result } = await world.host.judgeCheck(KIND, spec, { checkout: checkoutOf(state), deadline: DEADLINE });
  const readout = result.readout ?? [];
  const told = `${state.project} state ${state.n}: ${verdict}, ${String(cause)}: ${JSON.stringify({ failures: result.failures.map((f) => f.message), readout }).slice(0, 3000)}`;
  expect(verdict, told).toBe('PASS');
  expect(readout.length, `the readout is one line, the receipt: ${told}`).toBe(1);
  const receipt = JSON.parse(readout[0]!) as Receipt;
  expect(receipt.package, `the receipt names a package: ${told}`).not.toBeNull();
  return { state, line: readout[0]!, receipt, file: `${receipt.package!.sha256}.pck` };
}

export async function buildAll(world: World, states: State[], together: number): Promise<Built[]> {
  const built: Built[] = [];
  for (let from = 0; from < states.length; from += together) built.push(...(await Promise.all(states.slice(from, from + together).map((state) => build(world, state)))));
  return built;
}

export const packagesIn = (world: World): string[] => (existsSync(world.builds) ? readdirSync(world.builds).sort() : []);

export function expectResolves(world: World, built: Built, what: string): void {
  const file = join(world.builds, built.file);
  expect(existsSync(file), `${what}: its receipt's package ${built.file} is in ~/.deepbuild/builds, which holds ${packagesIn(world).join(', ')}`).toBe(true);
  const bytes = readFileSync(file);
  expect([sha256(bytes), bytes.length], `${what}: the file's bytes hash to the receipt's package`).toEqual([built.receipt.package!.sha256, built.receipt.package!.bytes]);
}

export function agePastAnyAge(world: World, files: string[], extraDays: number): void {
  const when = new Date(Date.now() - PAST_ANY_AGE - extraDays * DAY);
  for (const file of files) utimesSync(join(world.builds, file), when, when);
}

export async function sweptAway(world: World, gone: string[], what: string): Promise<void> {
  const left = (): string[] => gone.filter((file) => existsSync(join(world.builds, file)));
  if (!left().length) return;
  await new Promise<void>((done, fail) => {
    const watcher = watch(world.builds, () => { if (!left().length) finish(); });
    const timer = setTimeout(() => finish(Error(`${what}: ${SWEPT_WITHIN} ms on, the sweep hasn't removed ${left().join(', ')}; ~/.deepbuild/builds holds ${packagesIn(world).join(', ')}`)), SWEPT_WITHIN); // deadline: a sweep that never comes fails here instead of hanging the file
    function finish(error?: Error): void {
      clearTimeout(timer);
      watcher.close();
      if (error) fail(error);
      else done();
    }
    if (!left().length) finish();
  });
}

const fortyHex = (text: string): string => createHash('sha1').update(text).digest('hex');

export interface Task { ref: string; issue: number }
let issues = 0;
export async function task(world: World, title: string): Promise<Task> {
  const at = Date.now();
  const id = ulid(at);
  const ref = `task:${id}`;
  await world.record.append(CORE, { v: 1, id, kind: 'task.created', ts: at, subject: ref, data: { task_ref: ref, thread: id, owner: 'you', title } });
  return { ref, issue: ++issues };
}

export interface Claimed { claim: string; commit: string }
export async function claimWithReceipt(world: World, of: Task, attempt: number, built: Built): Promise<Claimed> {
  const commit = fortyHex(`${of.ref} ${attempt} ${built.file}`);
  const claimId = ulid(Date.now());
  const claim = `claim:${claimId}`;
  await world.record.append(CORE, { v: 3, id: claimId, kind: 'claim.made', ts: Date.now(), subject: claim, data: { task_ref: of.ref, attempt, commit, scope: 'task', predictions: [], hash: sha256(Buffer.from(of.ref)) } });
  const run = `run:${ulid(Date.now())}`;
  await world.record.append(CORE, { v: 1, id: ulid(Date.now()), kind: 'run.started', ts: Date.now(), subject: run, data: { run, check: KIND, claim, commit } });
  const sink = world.evidence.connect({ role: 'deepbuild', via: 'job' }).text({ kind: 'check.readout', source: run, redaction: 'complete', license: { name: 'local', allows: [] } });
  await sink.write(`${built.line}\n`);
  const put = await sink.close();
  if (put.status !== 'stored') throw Error(`BLOCKED: the evidence store refused a receipt as check.readout: ${put.reason}`);
  const readout = put.evidence.sha256;
  await world.record.append(CORE, {
    v: 1, id: ulid(Date.now()), kind: 'run.finished', ts: Date.now(), subject: run, evidence: [readout],
    data: { run, outcome: 'passed', tests_run: 1, passed: 1, runs: 1, evidence: [readout], check: KIND, assertion: null, expected: null, actual: null, step: null, points_to: null, findings: [], environment: `${process.platform}-${process.arch}` },
  });
  return { claim, commit };
}

export async function landOnMain(world: World, of: Task, claimed: Claimed): Promise<void> {
  await world.record.append(CORE, {
    v: 1, id: ulid(Date.now()), kind: 'landing.made', ts: Date.now(), subject: claimed.claim,
    data: { step: 'landed', repo: FORGE_REPO, pr: 100 + of.issue, issue: of.issue, head: claimed.commit, main: claimed.commit, commit: claimed.commit, tree: fortyHex(`tree ${claimed.commit}`), claim: claimed.claim, outcome: 'PASS', files: [], open: [] },
  });
}

export interface Hold { found: Promise<string[]>; release(): void }
export function holdOnceAPackageStands(world: World): Hold {
  const before = new Set(packagesIn(world));
  const supervisor = world.supervisor;
  const start = supervisor.start.bind(supervisor);
  const wait = supervisor.wait.bind(supervisor);
  const mine = new Set<string>();
  let marking = true;
  let release!: () => void;
  const released = new Promise<void>((done) => { release = done; });
  let report!: (files: string[]) => void;
  const found = new Promise<string[]>((done) => { report = done; });
  supervisor.start = (spec) => {
    if (marking) mine.add(spec.run);
    return start(spec);
  };
  supervisor.wait = async (run) => {
    const exit = await wait(run);
    if (marking && mine.has(run)) {
      const standing = packagesIn(world).filter((file) => !before.has(file));
      if (standing.length) {
        marking = false;
        report(standing);
        await released;
      }
    }
    return exit;
  };
  return { found, release: () => release() };
}
