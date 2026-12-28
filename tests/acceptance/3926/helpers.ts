import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openExtensionHost, openTrust, packageDigest, type ExtensionHost, type Installed } from '../../../packages/extension-host/src/index.ts';
import { openRecord, type Connection, type RecordStore } from '../../../packages/record/src/index.ts';
import { openSupervisor, type Supervisor } from '../../../packages/supervisor/src/index.ts';

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const DAY = 86_400_000;
export const ID = 'test/unload-terminals';
export const YOU: Connection = { writer: 'app', actor: 'you', scope: 'you' };

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key === 'AI_AGENT') delete process.env[key];
const HOME = realpathSync(mkdtempSync('/tmp/dh3926-home-'));
process.env.HOME = HOME;

const made: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(`/tmp/dh3926-${tag}-`));
  made.push(dir);
  return dir;
}

export function until(done: () => boolean, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    let tick: NodeJS.Immediate;
    // deadline: only bounds the wait for the event, so one that never comes reads as a value the test asserts on
    const bound = setTimeout(() => { clearImmediate(tick); resolve(done()); }, ms);
    const look = () => { if (done()) { clearTimeout(bound); resolve(true); } else tick = setImmediate(look); };
    tick = setImmediate(look);
  });
}

export interface Proc { pid: number; start: string }
const seen = new Map<number, string>();
function look(pid: number): { start: string; zombie: boolean } | null {
  const r = spawnSync('/bin/ps', ['-o', 'pid=,stat=,lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } });
  const m = /^\s*(\d+)\s+(\S+)\s+(.+?)\s*$/.exec((r.stdout ?? '').split('\n').find((l) => l.trim()) ?? '');
  return m ? { start: m[3]!, zombie: m[2]!.startsWith('Z') } : null;
}
export function proc(pid: number): Proc {
  const now = look(pid);
  if (!now) throw Error(`no process ${pid} to watch`);
  if (!seen.has(pid)) seen.set(pid, now.start);
  return { pid, start: seen.get(pid)! };
}
export function running(p: Proc): boolean {
  const now = look(p.pid);
  return !!now && !now.zombie && now.start === p.start;
}
function answers(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
export async function stillRuns(p: Proc, ms: number): Promise<boolean> {
  await until(() => !answers(p.pid), ms);
  return running(p);
}

export interface World { dir: string; record: RecordStore; sup: Supervisor; host: ExtensionHost }
const worlds: World[] = [];
export async function openWorld(): Promise<World> {
  const dir = tempDir('world');
  const home = join(dir, 'deepbuild');
  mkdirSync(home, { recursive: true });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const sup = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 2 * DAY } } } });
  const trust = await openTrust({ record, now: Date.now });
  const host = await openExtensionHost({ record, supervisor: sup, trust, home, release: [], now: Date.now });
  const w: World = { dir, record, sup, host };
  worlds.push(w);
  await host.ready();
  return w;
}

async function reap(dir: string): Promise<void> {
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  try {
    for (let after = 0; ;) {
      const page = await record.read({ after, limit: 1000 });
      for (const e of page) {
        const d = e.data as { pid?: unknown; start?: unknown };
        if (e.kind === 'process.tracked' && e.writer === 'core' && typeof d.pid === 'number' && typeof d.start === 'string' && running({ pid: d.pid, start: d.start })) {
          try { process.kill(d.pid, 'SIGKILL'); } catch { }
        }
      }
      if (page.length < 1000) break;
      after = page[page.length - 1]!.log_pos;
    }
  } finally {
    await record.close();
  }
}

afterAll(async () => {
  for (const w of worlds.splice(0)) {
    await w.host.close().catch(() => undefined);
    await w.sup.close().catch(() => undefined);
    await w.record.close().catch(() => undefined);
    await reap(w.dir).catch(() => undefined);
  }
  for (const [pid, start] of seen) if (running({ pid, start })) try { process.kill(pid, 'SIGKILL'); } catch { }
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  rmSync(HOME, { recursive: true, force: true });
}, 120_000);

export async function installed(host: ExtensionHost): Promise<Installed> {
  const dir = tempDir('pkg');
  cpSync(join(FIXTURES, 'unload-terminals'), dir, { recursive: true });
  for (const entry of readdirSync(dir)) if (entry.endsWith('.fixture')) renameSync(join(dir, entry), join(dir, entry.slice(0, -'.fixture'.length)));
  const path = join(dir, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  manifest.digest = packageDigest(dir);
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  const p = await host.install({ from: dir, builtBy: 'session:01K8A00000000000000003926A' });
  const checked = await host.check(p);
  if (!checked.passed) throw Error(`${p.id} failed its conformance: ${checked.reasons.join('; ')}`);
  await host.approve(YOU, p.id, 'run_as_you');
  return p;
}

export async function loaded(host: ExtensionHost, p: Installed): Promise<void> {
  const load = await host.load(p);
  if (load.status !== 'loaded') throw Error(`${p.id} didn't load: ${load.reason}`);
}

async function act(host: ExtensionHost, p: Installed, action: string, input: unknown): Promise<Record<string, unknown>> {
  const r = await host.callAction({ action, target: { handle: `ext:${p.id}`, version: p.version }, input, caller: YOU });
  if (r.status !== 'done') throw Error(`${action} didn't run: ${r.reason}`);
  return (r.output ?? {}) as Record<string, unknown>;
}

export interface Listed { terminal: string; run: string; pid: number; title: string }
export async function listed(host: ExtensionHost, p: Installed): Promise<Listed[]> {
  return ((await act(host, p, 'ext.unload-terminals.list', {})).terminals ?? []) as Listed[];
}

export interface Opened { terminal: string; program: Proc }
export async function openTerminal(host: ExtensionHost, p: Installed): Promise<Opened> {
  const dir = tempDir('program');
  const note = join(dir, 'pid');
  const out = await act(host, p, 'ext.unload-terminals.open', { argv: ['/bin/sh', '-c', `echo $$ > '${note}'; exec /bin/sleep 3600`], cwd: dir, title: 'sleeper' });
  const opened = out.opened as { terminal?: unknown } | undefined;
  if (typeof opened?.terminal !== 'string') throw Error(`deep.terminal.open answered no terminal: ${JSON.stringify(out)}`);
  const noted = (): number => { try { return Number(readFileSync(note, 'utf8').trim()) || 0; } catch { return 0; } };
  if (!(await until(() => noted() > 0, 30_000))) throw Error(`the terminal's program noted no PID in ${note} within 30 s`);
  const program = proc(noted());
  const now = await listed(host, p);
  if (now.length !== 1 || now[0]!.terminal !== opened.terminal) throw Error(`before anything stopped, the package's terminals read ${JSON.stringify(now)}, not the one it opened (${opened.terminal})`);
  if (!running(program)) throw Error(`the terminal's program (pid ${program.pid}) ended before the package was stopped`);
  return { terminal: opened.terminal, program };
}
