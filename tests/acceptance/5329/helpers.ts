import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openExtensionHost, openTrust, packageDigest, type ExtensionHost } from '../../../packages/extension-host/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';

export const C1 = '#5329.4efb8dfb';
export const C2 = '#5329.dc7fd3a5';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
export const BULK = fileURLToPath(new URL('./fixtures/bulk/', import.meta.url));
export const PLANT_ENV = 'DEEP_5329_PLANT';
export const STDOUT_CAP = 64 * 1024 * 1024;
export const TIMEOUT = 600_000;
export const ERODE_OUTPUTS = ['deposit', 'drainage', 'flow', 'height', 'height.f64', 'receipt'];
export type Plant = 'host_reads_stdout_only' | 'erode_answers_base64';

for (const key of Object.keys(process.env)) if (/^(CLAUDE|CODEX|DEEP_|AI_AGENT)/.test(key)) delete process.env[key];

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh5329-'));
  made.push(dir);
  return dir;
}
const ROOT = tempDir();
mkdirSync(join(ROOT, 'home'));
process.env.HOME = join(ROOT, 'home');
process.env.XDG_CACHE_HOME = join(ROOT, 'cache');

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export function letters(first: number, bytes: number): Buffer {
  const b = Buffer.alloc(bytes);
  for (let i = 0; i < bytes; i++) b[i] = first + (i % 26);
  return b;
}

function copyFixture(from: string, to: string): string {
  cpSync(from, to, { recursive: true });
  const rename = (dir: string): void => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) rename(path);
      else if (entry.endsWith('.fixture')) renameSync(path, path.slice(0, -'.fixture'.length));
    }
  };
  rename(to);
  const file = join(to, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(file, 'utf8')) as { digest: string };
  manifest.digest = packageDigest(to);
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  return to;
}

export interface Host { host: ExtensionHost; dir: string; close(): Promise<void> }
const hosts: Host[] = [];
export async function openHostWith(packages: ('bulk' | 'asset-tools')[]): Promise<Host> {
  const dir = tempDir();
  const home = join(dir, 'd');
  mkdirSync(home);
  const now = (): number => Date.now();
  const record = await openRecord({ path: join(dir, 'ledger.db'), now });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await openTrust({ record, now });
  const kept = new Map<string, string>();
  const host = await openExtensionHost({
    record, supervisor, trust, home, release: [], now, asks,
    secrets: { get: async (key) => kept.get(key), set: async (key, value) => { kept.set(key, value); }, delete: async (key) => { kept.delete(key); } },
    http: async (request) => { throw Error(`this suite makes no source call, and ${request.url} was asked for`); },
    canvas: async () => ({ outcome: 'qualified' }),
  });
  const opened: Host = {
    host, dir,
    close: async () => {
      await host.close().catch(() => undefined);
      await supervisor.close().catch(() => undefined);
      await record.close().catch(() => undefined);
    },
  };
  hosts.push(opened);
  await host.ready();
  for (const name of packages) {
    const folder = name === 'bulk' ? copyFixture(BULK, join(dir, 'bulk')) : ASSET_TOOLS;
    const installed = await host.install({ from: folder, builtBy: null, grant: {} });
    const checked = await host.check(installed);
    expect(checked.reasons, `${name} passes its conformance on this suite's host`).toEqual([]);
    const answer = await host.load(installed);
    expect(answer.status, `${name} loads on this suite's host: ${show(answer).split(dir).join('<tmp>')}`).toBe('loaded');
  }
  return opened;
}

export function toolOfKind(h: Host, kind: string): string {
  const listed = h.host.jobs().find((k) => k.kind === kind);
  const tool = listed?.tools[0]?.tool;
  expect(tool, `the host lists a tool of ${kind}: ${show(h.host.jobs().map((k) => k.kind))}`).toBeTypeOf('string');
  return tool!;
}

export async function planted<T>(plant: Plant, work: () => Promise<T>): Promise<T> {
  process.env[PLANT_ENV] = plant;
  try {
    return await work();
  } finally {
    delete process.env[PLANT_ENV];
  }
}

export async function refusalOf(work: () => Promise<unknown>): Promise<string> {
  try {
    await work();
    return '';
  } catch (e) {
    return e instanceof Error ? e.message.slice(0, 600) : String(e);
  }
}

export const totalBytes = (outputs: Record<string, Uint8Array>): number => Object.values(outputs).reduce((n, b) => n + b.length, 0);

export interface Png { width: number; height: number; depth: number; colour: number }
export function pngHeader(b: Uint8Array): Png {
  const png = Buffer.from(b.buffer, b.byteOffset, Math.min(b.length, 33));
  expect(png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && png.toString('latin1', 12, 16) === 'IHDR', 'a PNG starting with its IHDR').toBe(true);
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20), depth: png[24]!, colour: png[25]! };
}

export interface FolderRun { status: number | null; line: string; answer: Record<string, unknown>; written: string[]; files: Record<string, Buffer>; stderr: string }
export function runErodeWithFolder(entry: string, params: unknown, from: Buffer, plant?: Plant): FolderRun {
  const out = join(tempDir(), 'out');
  mkdirSync(out);
  const env: NodeJS.ProcessEnv = { PATH: '/usr/bin:/bin', HOME: join(ROOT, 'home'), DEEP_TARGET_TRIPLE: `${process.arch}-${process.platform}` };
  if (plant) env[PLANT_ENV] = plant;
  const input = JSON.stringify({ params, inputs: { from: from.toString('base64') }, out });
  const r = spawnSync(process.execPath, [entry], { cwd: join(entry, '..'), input, encoding: 'utf8', maxBuffer: 1 << 30, env, timeout: 300_000, killSignal: 'SIGKILL' });
  const line = (r.stdout ?? '').trim().split('\n').pop() ?? '';
  let answer: Record<string, unknown> = {};
  try { answer = JSON.parse(line) as Record<string, unknown>; } catch { answer = {}; }
  const written = readdirSync(out).sort();
  const files = Object.fromEntries(written.map((n) => [n, readFileSync(join(out, n))]));
  return { status: r.status, line, answer, written, files, stderr: (r.stderr ?? '').slice(-1500) };
}

afterAll(async () => {
  for (const h of hosts.splice(0)) await h.close();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);
