import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { afterAll, expect } from 'vitest';

export type Obj = { [key: string]: any };

export const REPO = join(import.meta.dirname, '..', '..', '..');
export const AC = {
  1: '#5877.302e4cb6',
  2: '#5877.5627d6fa',
  3: '#5877.8eb02909',
  4: '#5877.98cd357e',
  5: '#5877.60f47343',
  6: '#5877.f070621c',
} as const;
export const TIMEOUT = 3_000_000;
export const DOC = '01JF5877F00000000000000001';
export const PIECE = `${DOC}@1`;
export const RUNS = 20;
export const SEED = 5877;
export const SPAN_S = 120;
export const DRIVE = join(REPO, 'target', 'debug', 'deep-drive');
const PLAYTEST_DIR = join(REPO, 'packages', 'checks', 'playtest');
const PLAYER_FIXTURE = join(REPO, 'tests', 'acceptance', '184', 'fixtures', 'maze-player');
export const PLAYER_KIND = 'ext.maze-player.play';

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

const made: string[] = [];
const closers: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const close of closers.splice(0)) await close().catch(() => undefined);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-5877f-${tag}-`)));
  made.push(dir);
  return dir;
}

export function requireDrive(): void {
  if (!existsSync(DRIVE)) blocked(`no deep-drive is built at ${DRIVE.replace(REPO, '<repo>')}; build it with cargo build --locked -p deep-replica --bin deep-drive`);
}

export async function maze(): Promise<{ piece: Obj; assets: Record<string, string> }> {
  const kit = (await import('../../../packages/checks/playtest/kit.ts')) as Obj;
  return kit.pieces().maze;
}
export const POLICY: Obj = { policy: { pick: { arrow: { from: [0, 1, 2, 3], every: 0.25 } } } };
export const playtestInput = (o: Obj = {}): Obj => ({
  piece: PIECE, bots: [POLICY], runs: RUNS, seed: SEED, span: SPAN_S, stuck: { measure: 'maze.pos', by: 1, within: 10 },
  goals: [{ name: 'won', when: 'maze.won' }], frames: { every: 0 }, ...o,
});

export interface Machine { cores?: number; freeMb?: number }
export async function machineLease(m: Machine): Promise<Obj> {
  const leases = (await import('../../../packages/leases/src/index.ts')) as Obj;
  const before = { cores: process.env['DEEP_HUB_TEST_CORES'], file: process.env['DEEP_TEST_MEMORY_AVAILABLE_FILE'] };
  if (m.cores !== undefined) process.env['DEEP_HUB_TEST_CORES'] = String(m.cores);
  if (m.freeMb !== undefined) {
    const file = join(tempDir('mem'), 'available');
    writeFileSync(file, String(m.freeMb));
    process.env['DEEP_TEST_MEMORY_AVAILABLE_FILE'] = file;
  }
  try {
    return leases.replicaLease() as Obj;
  } finally {
    if (before.cores === undefined) delete process.env['DEEP_HUB_TEST_CORES'];
    else process.env['DEEP_HUB_TEST_CORES'] = before.cores;
    if (before.file === undefined) delete process.env['DEEP_TEST_MEMORY_AVAILABLE_FILE'];
    else process.env['DEEP_TEST_MEMORY_AVAILABLE_FILE'] = before.file;
  }
}
export const boundKind = (n: number): Obj => ({ name: 'replica', match: `pool(${n})`, cap: n, cooldown: 0, cost: 0 });
export const GPU_KIND: Obj = { name: 'gpu', match: 'exact', cap: 1000, cooldown: 0, cost: 0 };

export interface PlayLog { call: Obj; reply: Obj; started: number; ended: number }
export interface Hub { host: Obj; record: Obj; table: Obj; plays: PlayLog[]; player: { config: string; seen: string } | null }

export async function openHub(o: { kinds: Obj[]; player?: boolean }): Promise<Hub> {
  requireDrive();
  const hostEntry = (await import('../../../packages/extension-host/src/index.ts')) as Obj;
  const { openRecord } = (await import('../../../packages/record/src/index.ts')) as Obj;
  const { openAsks } = (await import('../../../packages/asks/src/index.ts')) as Obj;
  const { openSupervisor } = (await import('../../../packages/supervisor/src/index.ts')) as Obj;
  const { openLeases } = (await import('../../../packages/leases/src/index.ts')) as Obj;
  const { Replicas } = (await import('../../../packages/hub/src/drive.ts')) as Obj;
  const dir = tempDir('hub');
  const home = join(dir, 'deepbuild');
  mkdirSync(home, { recursive: true });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await hostEntry.openTrust({ record, now: Date.now });
  const table = await openLeases({ record, now: Date.now });
  for (const kind of o.kinds) await table.declare('core', kind);
  const replicas = new Replicas({ folder: join(dir, 'replicas'), now: Date.now, leases: () => table, plant: undefined });
  const { piece, assets } = await maze();
  const plays: PlayLog[] = [];
  const replica = async (c: Obj): Promise<Obj> => {
    if (c['piece'] !== PIECE) return { ok: false, error: { code: 'refused', message: `no piece ${String(c['piece'])} in this hub` } };
    const started = performance.now();
    const reply = (await replicas.play({ ...c, piece, assets })) as Obj;
    const { piece: _p, lease: _l, call: _c, ...call } = c;
    plays.push({ call, reply, started, ended: performance.now() });
    return reply;
  };
  const m = JSON.parse(readFileSync(join(PLAYTEST_DIR, 'deepbuild.json'), 'utf8')) as Obj;
  const release = [{ id: m['id'], version: String(m['version']), digest: hostEntry.packageDigest(PLAYTEST_DIR) }];
  let player: Hub['player'] = null;
  let pkg = '';
  if (o.player) {
    pkg = tempDir('player-pkg');
    cpSync(PLAYER_FIXTURE, pkg, { recursive: true });
    for (const e of readdirSync(pkg)) if (e.endsWith('.fixture')) renameSync(join(pkg, e), join(pkg, e.slice(0, -'.fixture'.length)));
    const config = join(tempDir('player'), 'config.json');
    player = { config, seen: `${config}.seen.jsonl` };
    writeFileSync(join(pkg, 'player.json'), JSON.stringify({ config }));
    const manifest = JSON.parse(readFileSync(join(pkg, 'deepbuild.json'), 'utf8')) as Obj;
    manifest['digest'] = hostEntry.packageDigest(pkg);
    writeFileSync(join(pkg, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    release.push({ id: manifest['id'], version: String(manifest['version']), digest: hostEntry.packageDigest(pkg) });
  }
  const host = (await hostEntry.openExtensionHost({ record, asks, supervisor: sup, trust, home, release, now: Date.now, replica, leases: table })) as Obj;
  closers.push(async () => { await host['close']().catch(() => undefined); await sup.close().catch(() => undefined); await record.close().catch(() => undefined); });
  await host['ready']();
  for (const from of [PLAYTEST_DIR, ...(o.player ? [pkg] : [])]) {
    const installed = await host['install']({ from, builtBy: null, grant: { docs: [DOC] } });
    const conformance = await host['check'](installed);
    expect(conformance.passed, `${from.replace(REPO, '<repo>')} passes conformance: ${show(conformance)}`).toBe(true);
    const load = await host['load'](installed);
    expect(load.status, `${from.replace(REPO, '<repo>')} loads: ${show(load)}`).toBe('loaded');
  }
  return { host, record, table, plays, player };
}

export async function runPlaytest(hub: Hub, input: Obj): Promise<Obj> {
  const spec = { kind: 'playtest', runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null, play: input };
  return (await hub.host['runCheck']('playtest', spec, { checkout: tempDir('checkout'), deadline: 3_600_000 })) as Obj;
}

export async function runPlayer(hub: Hub, input: Obj, plays: { piece: string; run: Obj }[]): Promise<Obj[]> {
  const p = hub.player!;
  writeFileSync(p.seen, '');
  writeFileSync(p.config, JSON.stringify({ plays, testsRun: plays.length, evidence: 'tracks', seen: p.seen }));
  const spec = { kind: PLAYER_KIND, runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null, play: input };
  await hub.host['runCheck'](PLAYER_KIND, spec, { checkout: tempDir('checkout'), deadline: 3_600_000 });
  return readFileSync(p.seen, 'utf8').split('\n').filter(Boolean).map((l) => (JSON.parse(l) as Obj)['reply'] as Obj);
}

export interface RunRow { test: string; seed: number; track: string; outcome: string; replay: string }
export function runRows(result: Obj, what: string): RunRow[] {
  const runs = (Array.isArray(result['runs']) ? result['runs'] : []) as Obj[];
  expect(runs.length, `${what}: the playtest lists its ${RUNS} runs: ${show({ outcome: result['outcome'], failures: result['failures'] })}`).toBe(RUNS);
  return runs.map((r) => ({ test: String(r['test']), seed: Number(r['seed']), track: String(r['track']), outcome: JSON.stringify(r['outcome']), replay: String(r['replay']) }));
}
export function differing(a: RunRow[], b: RunRow[]): string[] {
  return a.flatMap((x) => {
    const y = b.find((r) => r.test === x.test);
    if (!y) return [`${x.test}: missing`];
    const fields = (['seed', 'track', 'outcome', 'replay'] as const).filter((k) => x[k] !== y[k]);
    return fields.length ? [`${x.test}: ${fields.map((k) => `${k} ${x[k]} vs ${y[k]}`).join(', ')}`] : [];
  });
}

export interface Held { id: string; holder: string; kind: string; from: number; to: number }
export async function leaseHolds(record: Obj, kind: string): Promise<Held[]> {
  const rows = (await record.raw(`SELECT kind, subject, ts, data FROM events WHERE kind IN ('lease.acquired', 'lease.released') ORDER BY log_pos`)) as Obj[];
  const holds = new Map<string, Held>();
  for (const row of rows) {
    const data = JSON.parse(String(row['data'])) as Obj;
    if (data['resource']?.['kind'] !== kind) continue;
    const id = String(row['subject']);
    if (row['kind'] === 'lease.acquired') holds.set(id, { id, holder: String(data['holder']), kind, from: Number(row['ts']), to: Number.POSITIVE_INFINITY });
    else if (holds.has(id)) holds.get(id)!.to = Number(row['ts']);
  }
  return [...holds.values()];
}

export function mostAtOnce(holds: Held[]): number {
  const edges = holds.flatMap((h) => [[h.from, 1], [h.to, -1]] as [number, number][]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let now = 0;
  let most = 0;
  for (const [, d] of edges) { now += d; most = Math.max(most, now); }
  return most;
}

export async function gpuClients(pid: number): Promise<string[]> {
  if (process.platform === 'linux') {
    const fds = join('/proc', String(pid), 'fd');
    if (!existsSync(fds)) return blocked(`the replica process ${pid} has no ${fds} to read`);
    return readdirSync(fds).flatMap((fd) => {
      try {
        const to = readlinkSync(join(fds, fd));
        return /^\/dev\/(dri\/|nvidia|kfd|mali|accel\/)/.test(to) ? [to] : [];
      } catch {
        return [];
      }
    });
  }
  if (process.platform === 'darwin') {
    const out = spawnSync('ioreg', ['-r', '-l', '-d', '2', '-w', '0', '-c', 'IOAccelerator'], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } });
    if (out.status !== 0) return blocked(`ioreg exited ${String(out.status)}: the GPU's clients can't be read`);
    return out.stdout.split('\n').filter((l) => l.includes(`"IOUserClientCreator" = "pid ${pid},`));
  }
  return inconclusive(`no reading of a process's GPU clients on ${process.platform}`);
}

export interface Drive { pid: number; call(line: Obj): Promise<Obj>; end(): Promise<void> }
export async function startDrive(): Promise<Drive> {
  requireDrive();
  const dir = tempDir('drive');
  mkdirSync(join(dir, 'out'));
  mkdirSync(join(dir, 'home'));
  const child = spawn(DRIVE, ['--out', join(dir, 'out')], { env: { ...process.env, HOME: join(dir, 'home') }, stdio: ['pipe', 'pipe', 'pipe'] });
  const waiting: ((line: Obj) => void)[] = [];
  const exited = new Promise<void>((done) => child.once('exit', () => { for (const w of waiting.splice(0)) w({ exited: true }); done(); }));
  createInterface({ input: child.stdout! }).on('line', (line) => {
    let v: Obj;
    try { v = JSON.parse(line) as Obj; } catch { v = { unparsed: line.slice(0, 300) }; }
    waiting.shift()?.(v);
  });
  child.stderr!.resume();
  const next = (): Promise<Obj> => new Promise((done) => waiting.push(done));
  const first = await next();
  if (first['ready'] !== true) blocked(`deep-drive didn't say it was ready: ${show(first, 300)}`);
  const end = async (): Promise<void> => { child.stdin!.end(); await exited; };
  closers.push(end);
  return {
    pid: child.pid!,
    call: async (line) => {
      const reply = next();
      child.stdin!.write(`${JSON.stringify(line)}\n`);
      return reply;
    },
    end,
  };
}
