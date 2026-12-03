import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { fileURLToPath } from 'node:url';
import { admit, openWorld } from './world.ts';

type Fn = (...args: unknown[]) => unknown;
const SYNC = ['writeFileSync', 'appendFileSync', 'renameSync', 'rmSync', 'rmdirSync', 'unlinkSync', 'cpSync', 'copyFileSync', 'mkdirSync', 'mkdtempSync', 'symlinkSync', 'linkSync', 'truncateSync'];
const PROMISED = ['writeFile', 'appendFile', 'rename', 'rm', 'rmdir', 'unlink', 'cp', 'copyFile', 'mkdir', 'mkdtemp', 'symlink', 'link', 'truncate'];
const ON_FD = ['writeSync', 'fsyncSync', 'fdatasyncSync', 'ftruncateSync'];

const say = (line: string): void => { process.stdout.write(`${line}\n`); };

function countWrites(home: string, killAt: number): { count(): number; stop(): void } {
  const root = `${home}/extensions/`;
  const fds = new Set<number>();
  let n = 0;
  let on = true;
  const pathOf = (p: unknown): string | undefined => (typeof p === 'string' ? p : p instanceof URL ? fileURLToPath(p) : Buffer.isBuffer(p) ? p.toString('utf8') : undefined);
  const under = (args: unknown[]): boolean => args.slice(0, 2).some((a) => pathOf(a)?.startsWith(root) === true);
  const wrote = (): void => {
    if (!on) return;
    n++;
    if (n === killAt) process.kill(process.pid, 'SIGKILL');
  };
  const sync = fs as unknown as Record<string, Fn>;
  for (const name of SYNC) {
    const real = sync[name]!;
    sync[name] = (...args) => { const out = real(...args); if (under(args)) wrote(); return out; };
  }
  const open = sync.openSync!;
  sync.openSync = (...args) => {
    const fd = open(...args) as number;
    if (under(args)) {
      fds.add(fd);
      if (args[1] !== undefined && args[1] !== 'r' && args[1] !== fs.constants.O_RDONLY) wrote();
    }
    return fd;
  };
  const close = sync.closeSync!;
  sync.closeSync = (...args) => { fds.delete(args[0] as number); return close(...args); };
  for (const name of ON_FD) {
    const real = sync[name]!;
    sync[name] = (...args) => { const out = real(...args); if (fds.has(args[0] as number)) wrote(); return out; };
  }
  const promised = fs.promises as unknown as Record<string, Fn>;
  for (const name of PROMISED) {
    const real = promised[name]!;
    promised[name] = async (...args) => { const out = await real(...args); if (under(args)) wrote(); return out; };
  }
  syncBuiltinESMExports();
  return { count: () => n, stop: () => { on = false; } };
}

async function upgrade(dir: string, v1: string, v2: string): Promise<void> {
  const w = await openWorld(dir);
  await w.host.ready();
  await admit(w.host, v1);
  const pkg = await w.host.install({ from: v2, builtBy: null });
  const checked = await w.host.check(pkg);
  if (!checked.passed) throw Error(`BLOCKED: setup: ${pkg.id}@${pkg.version}'s conformance fails: ${checked.reasons.join('; ')}`);
  void w.host.load(pkg).catch(() => undefined);
  for (;;) {
    if ((await w.host.loaded()).some((l) => l.id === pkg.id && l.version === pkg.version)) break;
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  say(`LOADING ${pkg.id}@${pkg.version}`);
  setInterval(() => undefined, 60_000);
}

async function replace(dir: string, killAt: number, olds: string[], from: string): Promise<void> {
  const w = await openWorld(dir);
  await w.host.ready();
  for (const old of olds) await admit(w.host, old);
  say('SEEDED');
  const writes = countWrites(w.home, killAt);
  const pkg = await w.host.install({ from, builtBy: null });
  const checked = await w.host.check(pkg);
  const load = await w.host.load(pkg);
  writes.stop();
  say(`DONE ${writes.count()} ${checked.passed ? 'checked' : `unchecked: ${checked.reasons.join('; ')}`} ${load.status === 'loaded' ? 'loaded' : `refused: ${load.reason}`}`);
  await w.close();
  process.exit(0);
}

const [mode, dir, ...rest] = process.argv.slice(2);
try {
  if (mode === 'upgrade') await upgrade(dir!, rest[0]!, rest[1]!);
  else if (mode === 'replace') await replace(dir!, Number(rest[0]), rest.slice(1, -1), rest[rest.length - 1]!);
  else throw Error(`no mode ${String(mode)}`);
} catch (e) {
  say(`FAILED ${String((e as Error)?.stack ?? e)}`);
  process.exit(1);
}
