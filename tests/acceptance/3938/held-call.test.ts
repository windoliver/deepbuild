import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, it } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openExtensionHost, openTrust, packageDigest, type ActionResult, type ExtensionHost } from '../../../packages/extension-host/src/index.ts';
import { openRecord, type Connection, type RecordStore } from '../../../packages/record/src/index.ts';
import { openSupervisor, type Supervisor } from '../../../packages/supervisor/src/index.ts';

const C = '#3938.b4c518f2';
const ID = 'acceptance/once';
const ACTION = 'ext.once.run';
const FIXTURE = fileURLToPath(new URL('./fixtures/once/', import.meta.url));
const YOU: Connection = { writer: 'cli', actor: 'you', scope: 'you' };
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const IDLE_MS = 5 * MINUTE + 1000;
const BEGIN_MS = 15_000;
const STOPPING_MS = 2000;
const ANSWER_MS = 60_000;
const LATE = Symbol('late');

for (const key of Object.keys(process.env)) if (/^(CLAUDE|CODEX|DEEP_|AI_AGENT)/.test(key)) delete process.env[key];

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh3938-'));
  made.push(dir);
  return dir;
}
const ROOT = tempDir();
mkdirSync(join(ROOT, 'home'));
process.env.HOME = join(ROOT, 'home');
process.env.XDG_CACHE_HOME = join(ROOT, 'cache');

const text = (value: unknown): string => JSON.stringify(value) ?? 'undefined';

function bounded<T>(work: Promise<T>, ms: number): Promise<T | typeof LATE> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<typeof LATE>((done) => { timer = setTimeout(() => done(LATE), ms); }); // deadline: only bounds the wait for work the caller names, so a host that never does it fails instead of hanging
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

function shared<T>(make: () => Promise<T>): () => Promise<T> {
  let once: Promise<T> | undefined;
  return () => (once ??= make());
}

interface Step { what: 'start asked' | 'started' | 'cleanup asked' | 'cleaned'; run: string; pid?: number }
interface Hold { run: string; entered: Promise<void>; enter(): void; released: Promise<void>; release(): void }
interface Watch { steps: Step[]; hold: Hold | undefined; onStart: () => void }

function holding(run: string): Hold {
  let enter = (): void => undefined;
  let release = (): void => undefined;
  const entered = new Promise<void>((done) => { enter = done; });
  const released = new Promise<void>((done) => { release = done; });
  return { run, entered, enter: () => enter(), released, release: () => release() };
}

function idIn(folder: string): string | null {
  try { return (JSON.parse(readFileSync(join(folder, 'deepbuild.json'), 'utf8')) as { id?: string }).id ?? null; } catch { return null; }
}

function watched(real: Supervisor, watch: Watch): Supervisor {
  return new Proxy(real, {
    get(target, property) {
      const value: unknown = Reflect.get(target, property, target);
      if (property === 'start') {
        return async (spec: Parameters<Supervisor['start']>[0]) => {
          const mine = idIn(spec.cwd) === ID;
          if (mine) {
            watch.steps.push({ what: 'start asked', run: spec.run });
            watch.onStart();
          }
          const started = await target.start(spec);
          if (mine && started.status === 'started') watch.steps.push({ what: 'started', run: spec.run, pid: started.pid });
          return started;
        };
      }
      if (property === 'cleanup') {
        return async (run: string) => {
          const mine = watch.steps.some((step) => step.run === run);
          const hold = watch.hold?.run === run ? watch.hold : undefined;
          if (mine) watch.steps.push({ what: 'cleanup asked', run });
          if (hold) {
            hold.enter();
            await hold.released;
          }
          const cleaned = await target.cleanup(run);
          if (mine) watch.steps.push({ what: 'cleaned', run });
          return cleaned;
        };
      }
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    },
  });
}

function copied(to: string): string {
  cpSync(FIXTURE, to, { recursive: true });
  for (const entry of readdirSync(to)) if (entry.endsWith('.fixture')) renameSync(join(to, entry), join(to, entry.slice(0, -'.fixture'.length)));
  const file = join(to, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(file, 'utf8')) as { digest?: string };
  manifest.digest = packageDigest(to);
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  return to;
}

interface World {
  host: ExtensionHost;
  record: RecordStore;
  watch: Watch;
  now(): number;
  move(to: number): void;
  close(): Promise<void>;
}

const worlds: World[] = [];
async function open(): Promise<World> {
  const dir = tempDir();
  const home = join(dir, 'd');
  mkdirSync(home);
  let clock = Date.now();
  const now = (): number => clock;
  const record = await openRecord({ path: join(dir, 'ledger.db'), now });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now, settings: { asks: { unblock: { deadline_ms: 2 * DAY } } } });
  const trust = await openTrust({ record, now });
  const watch: Watch = { steps: [], hold: undefined, onStart: () => undefined };
  const kept = new Map<string, string>();
  const host = await openExtensionHost({
    record, supervisor: watched(supervisor, watch), trust, home, release: [], now, asks,
    secrets: { get: async (key) => kept.get(key), set: async (key, value) => { kept.set(key, value); }, delete: async (key) => { kept.delete(key); } },
    http: async (request) => { throw Error(`this suite makes no source call, and ${request.url} was asked for`); },
    canvas: async () => ({ outcome: 'qualified' }),
  });
  let closed = false;
  const world: World = {
    host, record, watch, now,
    move: (to) => { clock = Math.max(clock, to); },
    close: async () => {
      if (closed) return;
      closed = true;
      watch.hold?.release();
      await host.close().catch(() => undefined);
      await supervisor.close().catch(() => undefined);
      await record.close().catch(() => undefined);
    },
  };
  worlds.push(world);
  await host.ready();
  try {
    const installed = await host.install({ from: copied(join(dir, 'once')), builtBy: null, grant: {} });
    const checked = await host.check(installed);
    if (!checked.passed) throw Error(`its conformance fails: ${checked.reasons.join('; ')}`);
    const answer = await host.load(installed);
    if (answer.status !== 'loaded') throw Error(`it didn't load: ${answer.reason}`);
  } catch (error) {
    throw Error(`BLOCKED: setup: ${ID} isn't installed and loaded on this suite's hub: ${error instanceof Error ? error.message.split(dir).join('<tmp>') : String(error)}; this is not a pass`);
  }
  return world;
}

afterAll(async () => {
  for (const world of worlds.splice(0)) await world.close();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);

const call = (world: World, token: string): Promise<ActionResult> => world.host
  .callAction({ action: ACTION, target: { handle: `ext:${ID}`, version: '1.0.0' }, input: { token, at: String(world.now()) }, caller: YOU })
  .then((answer) => answer, (error: unknown): ActionResult => ({ status: 'refused', reason: `callAction threw: ${error instanceof Error ? error.message : String(error)}` }));

async function ranIn(world: World, token: string): Promise<string[]> {
  const prefix = `${ID} ran ${token} in `;
  const lives: string[] = [];
  for (let after = 0; ;) {
    const page = await world.record.read({ after, limit: 1000, kinds: ['task.created'] });
    for (const event of page) {
      const title = String((event.data as { title?: unknown }).title);
      if (title.startsWith(prefix)) lives.push(title.slice(prefix.length));
    }
    if (page.length < 1000) return lives;
    after = page[page.length - 1]!.log_pos;
  }
}

interface Ran { token?: unknown; life?: unknown; nth?: unknown }
const outputOf = (answer: ActionResult | typeof LATE): Ran => (answer !== LATE && answer.status === 'done' && typeof answer.output === 'object' && answer.output !== null ? answer.output as Ran : {});
const said = (answer: ActionResult | typeof LATE): string => (answer === LATE ? `no answer within ${ANSWER_MS / 1000} s` : text(answer));

interface Facts {
  firstRun: string;
  firstLife: string;
  whileStopping: { steps: Step[]; answer: ActionResult | undefined };
  afterwards: Step[];
  answer: ActionResult | typeof LATE;
  ranLate: string[];
  ranWarm: string[];
}

const scenario = shared(async (): Promise<Facts> => {
  const world = await open();
  const warm = await call(world, 'warm');
  const firstLife = outputOf(warm).life;
  const warmed = await ranIn(world, 'warm');
  const first = (await world.host.loaded()).find((row) => row.id === ID);
  const born = world.watch.steps.filter((step) => step.what === 'started');
  const firstRun = first?.run;
  if (typeof firstLife !== 'string' || warmed.length !== 1 || warmed[0] !== firstLife || typeof firstRun !== 'string' || born[born.length - 1]?.run !== firstRun) {
    throw Error(`BLOCKED: setup: before any idle time one call of ${ACTION} must be answered by ${ID}'s one process and leave one note of its run in the record, so that a later call's runs can be counted; the call was answered ${text(warm)}, the record holds ${warmed.length} notes of it (${warmed.join(', ') || 'none'}), the host lists ${text(first)}, and the supervisor was asked ${text(world.watch.steps)}; this is not a pass`);
  }
  const hold = holding(firstRun);
  world.watch.hold = hold;
  try {
    const seen = { entered: false };
    void hold.entered.then(() => { seen.entered = true; });
    const ticks: Promise<string | null>[] = [];
    const until = world.now() + IDLE_MS;
    while (!seen.entered && world.now() < until) {
      world.move(Math.min(until, world.now() + MINUTE));
      const tick = world.host.tick().then(() => null, (error: unknown) => (error instanceof Error ? error.message : String(error)));
      ticks.push(tick);
      await Promise.race([tick, hold.entered]);
    }
    const began = await bounded(hold.entered, BEGIN_MS);
    assert.ok(began !== LATE, `five idle minutes and a second after its last call, the host hasn't asked the supervisor to clean up ${ID}'s idle run ${firstRun} within ${BEGIN_MS / 1000} s of its tick, so no call can arrive while that process stops; the supervisor was asked ${text(world.watch.steps)}`);
    const mark = world.watch.steps.length;
    const asked = new Promise<'start'>((done) => { world.watch.onStart = () => done('start'); });
    const answered = call(world, 'late');
    const soon = await bounded(Promise.race([answered, asked]), STOPPING_MS);
    const whileStopping = { steps: world.watch.steps.slice(mark), answer: soon === LATE || soon === 'start' ? undefined : soon };
    hold.release();
    const answer = await bounded(answered, ANSWER_MS);
    const ticked = await bounded(Promise.all(ticks), ANSWER_MS);
    const failed = ticked === LATE ? [`a tick begun before the idle process's shutdown finished hasn't ended ${ANSWER_MS / 1000} s after it did`] : ticked.filter((error) => error !== null);
    assert.deepEqual(failed, [], `the host's ticks over the five idle minutes failed: ${failed.join('; ')}`);
    return { firstRun, firstLife, whileStopping, afterwards: world.watch.steps.slice(mark), answer, ranLate: await ranIn(world, 'late'), ranWarm: await ranIn(world, 'warm') };
  } finally {
    hold.release();
  }
});

it(`${C} while the idle process's shutdown is still in progress, a call that arrives starts no new process of the package and is not answered yet`, async () => {
  const { firstRun, whileStopping } = await scenario();
  const starts = whileStopping.steps.filter((step) => step.what === 'start asked');
  assert.equal(starts.length, 0, `${ID}'s idle run ${firstRun} was still being cleaned up, and within ${STOPPING_MS / 1000} s of a call arriving the supervisor was asked to start ${starts.length} more of its processes (${text(starts)}): the call is held until the shutdown finishes, and no process starts before`);
  assert.equal(whileStopping.answer, undefined, `${ID}'s idle run ${firstRun} was still being cleaned up, and the call that arrived then was already answered ${text(whileStopping.answer)}: it is held until the shutdown finishes`);
}, 180_000);

it(`${C} once the shutdown finishes exactly one fresh process of the package starts, and not before it finished`, async () => {
  const { firstRun, afterwards } = await scenario();
  const asked = afterwards.filter((step) => step.what === 'start asked');
  const started = afterwards.filter((step) => step.what === 'started');
  assert.ok(asked.length === 1 && started.length === 1, `for the call that arrived while ${ID}'s idle run ${firstRun} stopped, the supervisor was asked for ${asked.length} processes of the package and started ${started.length}: one fresh process starts; it was asked ${text(afterwards)}`);
  const cleanedAt = afterwards.findIndex((step) => step.what === 'cleaned' && step.run === firstRun);
  const askedAt = afterwards.findIndex((step) => step.what === 'start asked');
  assert.ok(cleanedAt !== -1 && askedAt > cleanedAt, `the fresh process was asked for before the supervisor's cleanup of the idle run ${firstRun} had finished: the supervisor was asked ${text(afterwards)}`);
}, 180_000);

it(`${C} the call that arrived while the idle process was stopping is answered, by a process other than the stopped one`, async () => {
  const { firstLife, answer } = await scenario();
  const output = outputOf(answer);
  assert.ok(answer !== LATE && answer.status === 'done' && output.token === 'late', `the call of ${ACTION} with the token late, which arrived while ${ID}'s idle process was stopping, was answered ${said(answer)}: it is delivered to the package and answered done with its own token`);
  assert.ok(typeof output.life === 'string' && output.life.length > 0, `the answer names no process that gave it: ${said(answer)}`);
  assert.notEqual(output.life, firstLife, `the held call was answered by the process ${text(output.life)}, the one the host had told to stop: a fresh process answers it`);
}, 180_000);

it(`${C} the action of the held call ran exactly once, with no loss and no duplicate execution`, async () => {
  const { firstLife, answer, ranLate, ranWarm } = await scenario();
  const output = outputOf(answer);
  assert.equal(ranLate.length, 1, `the record holds ${ranLate.length} notes of ${ACTION} running for the call that arrived while ${ID}'s idle process was stopping (in ${ranLate.join(', ') || 'no process'}), and the call was answered ${said(answer)}: its action runs once, neither lost nor run twice`);
  assert.equal(ranLate[0], output.life, `the one run of the held call was in the process ${ranLate[0]}, and its answer came from ${text(output.life)}`);
  assert.equal(output.nth, 1, `the answering process counts the held call as run ${text(output.nth)} of its action: it is the fresh process's first, run once`);
  assert.deepEqual(ranWarm, [firstLife], `the call answered before the package ever idled is on record as run ${ranWarm.length} times (in ${ranWarm.join(', ') || 'no process'}): starting the fresh process runs no earlier call again`);
}, 180_000);
