// Internal host primitives shared by the loading, source and job seams.
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import type { SlotFill, SlotKit } from '@deepbuild/conformance';
import type { Connection } from '@deepbuild/record';
import { after } from '@deepbuild/supervisor';
import type { Manifest } from './host-types.js';

export const CORE: Connection = { writer: 'core', actor: 'you', scope: 'you' };
export const CALL_MS = 10_000;
export const message = (e: unknown): string => String((e as Error)?.message ?? e);
export { isRecord as isPlain } from '@deepbuild/contracts/json';
export const texts = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
export const counted = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
export const whole = (n: unknown): n is number => counted(n) && n > 0;
export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
export const manifestOf = (folder: string): Manifest => JSON.parse(readFileSync(join(folder, 'deepbuild.json'), 'utf8')) as Manifest;
export function trustedPath(connection: Connection, what: string): void {
  if ((connection.writer !== 'app' && connection.writer !== 'cli') || connection.session !== undefined) {
    throw Error(`${what} only on your trusted path, the app or the CLI, not by ${connection.writer}${connection.session ? ` in session ${connection.session}` : ''}`);
  }
}

export async function onLoopback(server: Server): Promise<{ via: string; close(): Promise<void> }> {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  return {
    via: `127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
  };
}

export async function heldToKit<F extends SlotFill>(slot: string, what: string, fill: (revision: number) => F): Promise<string[]> {
  const { runKit, slotKits } = await import('@deepbuild/conformance');
  const kit = slotKits().find((k) => k.slot === slot) as SlotKit<F> | undefined;
  if (!kit) return [`the conformance package ships no ${slot} kit, so its ${what} is unkitted`];
  const report = await runKit(kit, fill(kit.revision), { parts: ['fixed'] });
  const failed = report.cases.find((c) => c.outcome !== 'PASS');
  return report.verdict === 'PASS' ? [] : [`its ${what} reads ${report.verdict} on ${slot}'s kit${failed ? ` at ${failed.id}: ${failed.message}` : ''}`];
}

/** The host's existing atomic JSON files, kept under extensions/. */
export class HostFiles {
  /** What `kept` last read of each file, with that file's identity, size and time. */
  private readonly last = new Map<string, { key: string; value: unknown }>();
  private readonly unreadable = new Set<string>();
  constructor(private readonly home: string, private readonly safe = false) {}
  read<T>(name: string): Record<string, T> {
    const path = join(this.home, 'extensions', name);
    return existsSync(path) ? this.parsed<T>(name, readFileSync(path, 'utf8')) : {};
  }
  private parsed<T>(name: string, text: string): Record<string, T> {
    if (!this.safe) return JSON.parse(text) as Record<string, T>;
    try {
      return JSON.parse(text) as Record<string, T>;
    } catch (e) {
      if (!this.unreadable.has(name)) process.stderr.write(`deep hub: extensions/${name} doesn't read (${message(e)}); safe mode reads it as empty and leaves it as it is\n`);
      this.unreadable.add(name);
      return {};
    }
  }
  /** A file as `read` gives it, read again only once its identity, size or time changed (#2648); not for changing. */
  kept<T>(name: string): Readonly<Record<string, T>> {
    const path = join(this.home, 'extensions', name);
    let key = 'none';
    try {
      const s = statSync(path);
      key = `${s.ino}:${s.size}:${s.mtimeMs}`;
    } catch { /* none yet */ }
    const last = this.last.get(name);
    if (last?.key === key) return last.value as Record<string, T>;
    const value = key === 'none' ? {} : this.parsed<T>(name, readFileSync(path, 'utf8'));
    this.last.set(name, { key, value });
    return value;
  }
  save(name: string, value: unknown): void {
    if (this.unreadable.has(name)) throw Error(`extensions/${name} doesn't read, so safe mode leaves it as it is: move it aside to change it`);
    const path = join(this.home, 'extensions', name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(`${path}.tmp`, JSON.stringify(value, null, 2));
    renameSync(`${path}.tmp`, path);
    this.last.delete(name);
  }
}

/** The packages installed under `home`, by ID, read before a host opens there (#1415). */
export const installedIds = (home: string): string[] => Object.keys(new HostFiles(home).read('installed.json'));

export class Overran extends Error {}
export class Turns {
  private last: Promise<void> = Promise.resolve();
  take<T>(work: () => Promise<T>): Promise<T> {
    const now = this.last.then(work);
    this.last = now.then(() => undefined, () => undefined);
    return now;
  }
}
export async function within<T>(ms: number, what: string, work: Promise<T>): Promise<T> {
  return stretchable(ms, what, work).done;
}
export function withinClock<T>(now: () => number, ms: number, what: string, work: Promise<T>): Promise<T> {
  const end = now() + ms;
  let settled = false;
  const late = new Promise<never>((_, reject) => {
    const look = (): void => { if (!settled) { if (now() >= end) reject(new Overran(`${what} took longer than ${ms} ms`)); else after(Math.min(100, end - now()), look); } };
    look();
  });
  return Promise.race([work, late]).finally(() => { settled = true; });
}
/** A running model job can extend its enclosing action's deadline. */
export function stretchable<T>(ms: number, what: string, work: Promise<T>): { done: Promise<T>; until: (ms: number) => void } {
  let disarm = (): void => undefined;
  let overran = (_: Error): void => undefined;
  const start = Date.now();
  let end = start + ms;
  const arm = (): void => {
    disarm();
    disarm = after(end - Date.now(), () => overran(new Overran(`${what} took longer than ${end - start} ms`)));
  };
  const late = new Promise<never>((_, reject) => { overran = reject; });
  arm();
  return {
    done: Promise.race([work, late]).finally(() => disarm()),
    until: (more) => {
      if (Date.now() + more <= end) return;
      end = Date.now() + more;
      arm();
    },
  };
}
export { registerDevice } from './devices.js';
