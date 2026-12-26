import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openLeases, type LeaseTable } from '../../../packages/leases/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';

type Obj = { [key: string]: any };

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const AC4 = '#5877.98cd357e';
const DRIVE = join(REPO, 'target', 'debug', 'deep-drive');
const PLAYTEST_DIR = join(REPO, 'packages', 'checks', 'playtest');
const FIXTURES = join(PLAYTEST_DIR, 'fixtures');
const DOC = '01JB5877G00000000000000001';
const PIECE = `${DOC}@1`;
const BOUND = 4;
const RUNS = 20;
const TURN_MS = 250;

const made: string[] = [];
const children: ChildProcessWithoutNullStreams[] = [];
const closers: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const close of closers.splice(0)) await close().catch(() => undefined);
  for (const c of children.splice(0)) c.kill('SIGKILL');
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-5877g-${tag}-`)));
  made.push(dir);
  return dir;
}

const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex');

function mazePiece(): { piece: Obj; assets: Record<string, string>; bot: Obj } {
  const program = readFileSync(join(FIXTURES, 'maze.wasm'));
  const route = readFileSync(join(FIXTURES, 'route-bot.wasm'));
  const piece = {
    seed: 184, class: 'figure', controls: { arrow: { kind: 'slider', range: [0, 3], increment: 1, default: 0 } },
    items: { maze: { kind: 'logic@1', params: { program: sha(program), step_rate: 60, reads: ['arrow'], writes: { pos: { type: 'i32', count: 2 }, won: { type: 'i32' }, presses: { type: 'i32' } } } } },
  };
  const assets = { [sha(program)]: program.toString('base64'), [sha(route)]: route.toString('base64') };
  return { piece, assets, bot: { logic: { program: sha(route), reads: ['maze.pos'], plays: { press: 'arrow' } } } };
}

class Drive {
  private readonly waiting: ((line: Obj) => void)[] = [];
  private readonly child: ChildProcessWithoutNullStreams;
  readonly ready: Promise<Obj>;
  constructor(out: string, home: string) {
    const child = spawn(DRIVE, ['--out', out], { cwd: REPO, env: { ...process.env, HOME: home }, stdio: ['pipe', 'pipe', 'pipe'] });
    children.push(child);
    child.stderr.resume();
    createInterface({ input: child.stdout }).on('line', (line) => {
      let value: Obj;
      try { value = JSON.parse(line) as Obj; } catch { value = { unparsed: line.slice(0, 300) }; }
      this.waiting.shift()?.(value);
    });
    child.once('exit', (code, signal) => { for (const wake of this.waiting.splice(0)) wake({ exited: code ?? signal }); });
    this.ready = new Promise((done) => this.waiting.push(done));
    this.child = child;
  }
  call(line: Obj): Promise<Obj> {
    const reply = new Promise<Obj>((done) => this.waiting.push(done));
    this.child.stdin.write(`${JSON.stringify(line)}\n`);
    return reply;
  }
}

class Replicas {
  private readonly free: Drive[];
  private readonly queue: ((d: Drive) => void)[] = [];
  constructor(drives: Drive[], private readonly body: Obj, private readonly assets: Record<string, string>) { this.free = [...drives]; }
  readonly play = async (c: Obj): Promise<Obj> => {
    const { call: _call, piece, lease: _lease, ...run } = c;
    if (piece !== PIECE) return { ok: false, error: { code: 'refused', message: `no piece ${String(piece)} in this hub` } };
    const drive = this.free.shift() ?? await new Promise<Drive>((done) => this.queue.push(done));
    try {
      return await drive.call({ ...run, call: 'play', piece: this.body, assets: this.assets });
    } finally {
      const next = this.queue.shift();
      if (next) next(drive); else this.free.push(drive);
    }
  };
}

interface Hold { holder: string; granted: number; released: number }

function heldTable(table: LeaseTable, holds: Hold[]): LeaseTable {
  const open = new Map<string, Hold>();
  return new Proxy(table, {
    get(target, name, receiver) {
      if (name === 'lease') {
        return async (...args: Parameters<LeaseTable['lease']>) => {
          const got = await target.lease(...args);
          if (got.status === 'granted' && got.lease.resource.kind === 'replica') {
            const hold = { holder: got.lease.holder, granted: performance.now(), released: Number.NaN };
            open.set(got.lease.id, hold);
            holds.push(hold);
          }
          return got;
        };
      }
      if (name === 'release') {
        return async (...args: Parameters<LeaseTable['release']>) => {
          const hold = open.get(args[0]);
          if (hold) { hold.released = performance.now(); open.delete(args[0]); }
          return target.release(...args);
        };
      }
      const value = Reflect.get(target, name, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

function longestWithNone(mine: Hold[], from: number, to: number): { ms: number; at: number } {
  const edges = mine.flatMap((h) => [{ t: h.granted, d: 1 }, { t: h.released, d: -1 }]).sort((a, b) => a.t - b.t || b.d - a.d);
  let held = 0;
  let since = from;
  let longest = { ms: 0, at: from };
  for (const e of edges) {
    if (held === 0 && e.d === 1 && e.t - since > longest.ms) longest = { ms: e.t - since, at: since };
    held += e.d;
    if (held === 0) since = e.t;
  }
  if (held === 0 && to - since > longest.ms) longest = { ms: to - since, at: since };
  return longest;
}

async function openHub(holds: Hold[]): Promise<Obj> {
  if (!existsSync(DRIVE)) throw Error(`BLOCKED: no deep-drive at ${DRIVE.replace(REPO, '<repo>')}; build it with cargo build -p deep-replica --bin deep-drive`);
  const hostEntry = await import('../../../packages/extension-host/src/index.ts');
  const dir = tempDir('hub');
  const home = join(dir, 'deepbuild');
  mkdirSync(home, { recursive: true });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await hostEntry.openTrust({ record, now: Date.now });
  const table = await openLeases({ record, now: Date.now });
  await table.declare('core', { name: 'replica', match: `pool(${BOUND})`, cap: BOUND, cooldown: 0, cost: 0 });
  const { piece, assets, bot } = mazePiece();
  const drives = Array.from({ length: BOUND }, (_, i) => {
    const out = join(dir, `replica-${i}`);
    mkdirSync(join(out, 'home'), { recursive: true });
    return new Drive(out, join(out, 'home'));
  });
  for (const d of drives) expect((await d.ready)['ready'], 'deep-drive says it is ready').toBe(true);
  const replicas = new Replicas(drives, piece, assets);
  const manifest = JSON.parse(readFileSync(join(PLAYTEST_DIR, 'deepbuild.json'), 'utf8')) as Obj;
  const host = await hostEntry.openExtensionHost({
    record, asks, supervisor: sup, trust, home, now: Date.now, leases: heldTable(table, holds), replica: replicas.play,
    release: [{ id: String(manifest['id']), version: String(manifest['version']), digest: hostEntry.packageDigest(PLAYTEST_DIR) }],
  } as unknown as Parameters<typeof hostEntry.openExtensionHost>[0]) as unknown as Obj;
  closers.push(async () => { await host['close']().catch(() => undefined); await sup.close().catch(() => undefined); await record.close().catch(() => undefined); });
  await host['ready']();
  const installed = await host['install']({ from: PLAYTEST_DIR, builtBy: null, grant: { docs: [DOC] } });
  expect((await host['check'](installed)).passed, 'the playtest plug-in passes conformance').toBe(true);
  expect((await host['load'](installed)).status, 'the playtest plug-in loads').toBe('loaded');
  return { host, bot };
}

const playtest = (bot: Obj, seed: number): Obj => ({
  kind: 'playtest', runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null,
  play: { piece: PIECE, bots: [bot], runs: RUNS, seed, span: 120, stuck: { measure: 'maze.pos', by: 1, within: 10 }, goals: [{ name: 'won', when: 'maze.won' }] },
});

describe(`${AC4} two sessions asking for twenty replicas are granted in turn`, () => {
  it(`${AC4} AC4: two sessions asking for twenty are granted in turn, neither waits longer than one run; the planted one-session lease fails, naming the wait`, async () => {
    const holds: Hold[] = [];
    const { host, bot } = await openHub(holds);
    const sessions = [5877, 5878].map(async (seed) => {
      const started = performance.now();
      const result = (await host['runCheck']('playtest', playtest(bot, seed), { checkout: tempDir('checkout'), deadline: 3_600_000 })) as Obj; // deadline: two sessions' forty plays of a two-minute maze each, far under an hour on a loaded machine
      return { seed, started, ended: performance.now(), result };
    });
    const ran = await Promise.all(sessions);
    for (const { seed, result } of ran) {
      expect(result['outcome'], `session ${seed}'s playtest passes: ${JSON.stringify(result['failures']).slice(0, 1500)}`).toBe('passed');
      expect(result['testsRun'], `session ${seed}'s playtest counts its twenty runs`).toBe(RUNS);
      expect(result['at_once'], `session ${seed} is granted the lease's bound of ${BOUND} of the twenty it asked for`).toBe(BOUND);
    }
    const holders = [...new Set(holds.map((h) => h.holder))];
    expect(holders.length, `the replica lease was held by the two sessions' checks: ${holders.join(', ')}`).toBe(2);
    expect(holds.every((h) => Number.isFinite(h.released)), 'every replica lease was released').toBe(true);
    const run = Math.max(...holds.map((h) => h.released - h.granted));
    const waits = holders.map((holder) => {
      const mine = holds.filter((h) => h.holder === holder);
      const first = Math.min(...ran.map((r) => r.started));
      const last = Math.max(...mine.map((h) => h.released));
      return { holder, mine: mine.length, ...longestWithNone(mine, first, last) };
    });
    const named = waits.map((w) => `${w.holder} (${w.mine} holds) waited ${Math.round(w.ms)} ms with no replica, from ${Math.round(w.at - Math.min(...ran.map((r) => r.started)))} ms`).join('; ');
    for (const w of waits) {
      expect(w.ms, `${named}; one run's length is ${Math.round(run)} ms and the lease's turn ${TURN_MS} ms: ${w.holder} waited longer than one run while the other session held its replicas`).toBeLessThanOrEqual(run + TURN_MS);
    }
  }, 5_400_000); // deadline: two playtests of twenty two-minute runs on four replicas, far under ninety minutes on a loaded machine
});
