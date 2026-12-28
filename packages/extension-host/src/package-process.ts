import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createServer, type Socket } from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ulid } from '@deepbuild/record';
import type { Supervisor } from '@deepbuild/supervisor';
import { peer } from '../runtime/deep.mjs';
import { within } from './host-shared.js';
import type { Ext } from './host-types.js';
import { NODE_HOME, NODE_LIBS } from './node-runtime.js';

const RUNTIME = fileURLToPath(new URL('../runtime/', import.meta.url));
const RUNNER = join(RUNTIME, 'runner.mjs');
export const LOAD_MS = 10_000;
const IDLE_MS = 5 * 60_000;
const INTERPRETERS = ['python3', 'python', 'node', 'ruby', 'perl'];
const COMMAND_LINE_TOOLS = '/Library/Developer/CommandLineTools';
const DECLARES = /^deep\.(?:register[A-Z]\w*|on|store|provide|use|schedule)$/;
const holdsOpen = (ext: Ext): boolean => ext.channels.size > 0 || ext.index !== undefined || ext.leased.length > 0 || ext.environmentStarts.size > 0 || ext.environmentStops.size > 0 || [...ext.sources.values()].some((source) => source.variant === 'stream');

function sentOnce(): (params: unknown) => unknown {
  let held: WeakRef<object> | undefined;
  return (params) => {
    const asked = params as { spec?: { outputs?: unknown } } | null;
    const outputs = asked?.spec?.outputs;
    if (typeof outputs !== 'object' || outputs === null) return params;
    if (held?.deref() === outputs) return { ...asked, spec: { ...asked!.spec, outputs: null }, outputs: 'held' };
    held = new WeakRef(outputs);
    const first = new Map<string, string>();
    const same: Record<string, string> = {};
    const sent = Object.fromEntries(Object.entries(outputs).map(([name, value]) => {
      const earlier = typeof value === 'string' ? first.get(value) : undefined;
      if (earlier !== undefined) same[name] = earlier;
      else if (typeof value === 'string') first.set(value, name);
      return [name, earlier === undefined ? value : null];
    }));
    return { ...asked, spec: { ...asked!.spec, outputs: sent }, outputs: 'hold', same };
  };
}

function interpreter(folder: string): { read: string[]; env: Record<string, string> } {
  const none = { read: [], env: {} };
  const first = readFileSync(join(folder, 'main'), 'utf8').split('\n', 1)[0] ?? '';
  const program = first.startsWith('#!') ? first.slice(2).trim().split(/\s+/)[0] ?? '' : '';
  if (!program.startsWith('/') || !existsSync(program)) return none;
  const real = realpathSync(program);
  const known = (process.env.PATH ?? '').split(':').filter((dir) => dir.startsWith('/'))
    .some((dir) => INTERPRETERS.some((name) => existsSync(join(dir, name)) && realpathSync(join(dir, name)) === real));
  if (!known) return none;
  const mac = process.platform === 'darwin';
  if (mac && real === '/usr/bin/python3') return existsSync(COMMAND_LINE_TOOLS) ? { read: [COMMAND_LINE_TOOLS], env: { DEVELOPER_DIR: COMMAND_LINE_TOOLS } } : none;
  const install = (mac ? /^(.+\.framework\/Versions\/[^/]+)\//.exec(real)?.[1] : undefined) ?? dirname(dirname(real));
  const holds = (path: string): boolean => path === install || path.startsWith(`${install}/`);
  return install.split('/').filter(Boolean).length >= 3 && !holds(realpathSync(homedir())) && !holds(folder) ? { read: [install], env: {} } : none;
}

interface Kept {
  wire?: (method: string, params: unknown) => Promise<unknown>;
  end?: () => Promise<void>;
  ending?: Promise<void>;
  busy: number;
  last: number;
  stopped: boolean;
  waking?: Promise<void>;
  load?: unknown;
  declared: Map<string, unknown[]>;
  seen: Map<string, number>;
}

interface ProcessHost {
  supervisor: Supervisor;
  home: string;
  now(): number;
  dispatch(ext: Ext, method: string, params: unknown, scope?: string): Promise<unknown>;
  gone(ext: Ext): void;
}

export class PackageProcesses {
  private readonly kept = new WeakMap<Ext, Kept>();
  constructor(private readonly host: ProcessHost) {}

  async start(ext: Ext): Promise<void> {
    const kept: Kept = this.kept.get(ext) ?? { busy: 0, last: 0, stopped: false, declared: new Map(), seen: new Map() };
    this.kept.set(ext, kept);
    kept.stopped = false;
    kept.seen.clear();
    ext.stop = async () => {
      kept.stopped = true;
      await kept.waking?.catch(() => undefined);
      await kept.end?.();
    };
    await this.connect(ext, kept);
  }

  calling(ext: Ext, method: string, params: unknown, apply: () => Promise<unknown>): Promise<unknown> {
    const kept = this.kept.get(ext);
    if (!kept) return apply();
    const key = DECLARES.test(method) ? `${method} ${JSON.stringify(params)}` : undefined;
    if (key !== undefined) {
      const nth = kept.seen.get(key) ?? 0;
      kept.seen.set(key, nth + 1);
      const made = kept.declared.get(key) ?? [];
      if (nth < made.length) return Promise.resolve(made[nth]);
    }
    kept.busy++;
    return apply().then((result) => {
      if (key !== undefined) kept.declared.set(key, [...(kept.declared.get(key) ?? []), result]);
      return result;
    }).finally(() => {
      kept.busy--;
      kept.last = this.host.now();
    });
  }

  async rest(exts: Iterable<Ext>): Promise<void> {
    const now = this.host.now();
    await Promise.all([...exts].map(async (ext) => {
      const kept = this.kept.get(ext);
      if (!kept?.wire || !ext.live || kept.busy || kept.waking || now - kept.last < IDLE_MS || holdsOpen(ext)) return;
      await kept.end?.();
    }));
  }

  private async asked(ext: Ext, kept: Kept, method: string, params: unknown): Promise<unknown> {
    if (method === 'load') kept.load = params;
    kept.busy++;
    try {
      if (!kept.wire) {
        if (kept.stopped) throw Error(`${ext.entry.id} has stopped`);
        await (kept.waking ??= this.wake(ext, kept).finally(() => { delete kept.waking; }));
      }
      return await kept.wire!(method, params);
    } finally {
      kept.busy--;
      kept.last = this.host.now();
    }
  }

  private async wake(ext: Ext, kept: Kept): Promise<void> {
    await kept.ending;
    ext.run = `run:${ulid(this.host.now())}`;
    kept.seen.clear();
    await this.connect(ext, kept);
    try {
      await within(LOAD_MS, `${ext.entry.id}'s start`, kept.wire!('load', kept.load));
    } catch (e) {
      await kept.end?.();
      throw e;
    }
  }

  private async connect(ext: Ext, kept: Kept): Promise<void> {
    const { supervisor } = this.host;
    const folder = ext.folder;
    const run = ext.run!;
    const entry = existsSync(join(folder, 'index.ts')) ? 'index.ts' : 'main';
    const dir = mkdtempSync(join(this.host.home, 'ext-'));
    const path = join(dir, 's');
    const server = createServer();
    try {
      await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(path, resolve); });
      const connected = new Promise<Socket>((resolve) => server.once('connection', resolve));
      const runs = entry === 'main' ? interpreter(folder) : { read: [], env: {} };
      const started = await supervisor.start({
        run, argv: [process.execPath, RUNNER, path, folder, entry], cwd: folder, inherit: false, env: { PATH: '/usr/bin:/bin', HOME: folder, ...(NODE_LIBS.length ? { OPENSSL_CONF: '/dev/null' } : {}), ...runs.env },
        grant: { read: [NODE_HOME, ...NODE_LIBS, RUNTIME, ...runs.read], sockets: [path] },
      });
      if (started.status !== 'started') throw Error(`the sandbox held it: BLOCKED on ${started.kind}`);
      const cleanup = async (): Promise<void> => { ext.cleaned = await supervisor.cleanup(run).catch(() => undefined); };
      kept.end = cleanup;
      const early = supervisor.wait(run).then((exit) => Promise.reject(Error(`it exited (${exit.code ?? exit.signal}) before it connected`)));
      early.catch(() => undefined);
      let socket: Socket;
      try {
        socket = await within(LOAD_MS, `${ext.entry.id}'s start`, Promise.race([connected, early]));
      } catch (e) {
        await supervisor.cleanup(run).catch(() => undefined);
        throw e;
      }
      const wire = peer(socket, (method, params, scope) => this.host.dispatch(ext, method, params, scope));
      let ended = false;
      socket.once('close', () => { if (!ended) this.host.gone(ext); });
      ext.ask = (method, params) => this.asked(ext, kept, method, params);
      const outputsOnce = sentOnce();
      kept.wire = (method, params) => wire.call(method, method === 'run' ? outputsOnce(params) : params);
      kept.last = this.host.now();
      kept.end = async () => {
        ended = true;
        delete kept.wire;
        delete kept.end;
        socket.end();
        await (kept.ending = cleanup());
      };
      if (process.platform === 'linux') await within(LOAD_MS, `${ext.entry.id}'s start`, supervisor.lives(run));
      if (!ext.ask) throw Error('it exited before it could load');
    } finally {
      server.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }
}
