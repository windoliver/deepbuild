// What the host's tests share: temp folders and opened stores, closed and removed after each file, and packages of code.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openAsks } from '@deepbuild/asks';
import { openRecord } from '@deepbuild/record';
import { openSupervisor } from '@deepbuild/supervisor';
import { expect } from 'vitest';
import { openExtensionHost, openTrust, packageDigest, type ExtensionHost, type ExtensionHostOptions } from '../src/index.js';

/** The preview methods a package's code calls, which its manifest lists by name since #139 (requires.preview). */
const PREVIEW = /\bdeep\.(on|registerResolver|registerSource|registerEnvironment|lease|registerView|readNow|registerAdapter|registerRoute|registerIndex|record\.append|record\.query|evidence\.put|asks\.create|config\.get|notices\.send|store|schedule|secret|send|provide|use|read|fetch|registerAction)\(/g;
const previewOf = (code: string): { requires?: { preview: string[] } } => {
  const used = [...new Set([...code.matchAll(PREVIEW)].map((m) => `deep.${m[1]}`))].sort();
  return used.length ? { requires: { preview: used } } : {};
};

const dirs: string[] = [];
/** What a test opened, closed last-first by `cleanup`. */
export const closing: { close(): Promise<void> }[] = [];
/** Each file's afterAll: closes what its tests opened and removes their folders. */
export async function cleanup(): Promise<void> {
  for (const c of closing.reverse()) await c.close();
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
}
export const temp = (): string => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), 'deep-ext-test-')));
  dirs.push(d);
  return d;
};

type Core = Awaited<ReturnType<typeof openCore>>;
export async function openCore(now: () => number = Date.now) {
  const dir = temp();
  const record = await openRecord({ path: join(dir, 'ledger.db'), now });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  closing.push(record, supervisor);
  const home = join(dir, 'home');
  mkdirSync(home);
  return { dir, home, record, asks, supervisor, trust: await openTrust({ record, now }) };
}
export async function openHost({ record, supervisor, trust, home }: Core, options: Partial<ExtensionHostOptions> = {}): Promise<ExtensionHost> {
  const h = await openExtensionHost({ record, supervisor, trust, home, now: Date.now, release: [], ...options });
  closing.push(h);
  await h.ready();
  return h;
}
type From = Parameters<ExtensionHost['install']>[0];
export async function passing(h: ExtensionHost, from: From) {
  const p = await h.install(from);
  const { passed, reasons } = await h.check(p);
  expect(passed, reasons.join('; ')).toBe(true);
  return p;
}
export async function running(h: ExtensionHost, from: From) {
  const p = await passing(h, from);
  expect((await h.load(p)).status).toBe('loaded');
  return p;
}

/** A package of `code`, its manifest's id and fields given, its digest stamped. */
export function pkgOf(id: string, code: string, fields: Record<string, unknown> = {}, file = 'index.ts'): string {
  const folder = temp();
  writeFileSync(join(folder, file), code, { mode: file === 'main' ? 0o755 : 0o644 });
  const manifest = { id, version: '1.0.0', digest: '', ...previewOf(code), ...fields };
  writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify(manifest));
  manifest.digest = packageDigest(folder);
  writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify(manifest));
  return folder;
}
