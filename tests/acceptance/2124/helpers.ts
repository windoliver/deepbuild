import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openAsks } from '@deepbuild/asks';
import { openExtensionHost, openTrust, packageDigest, type ExtensionHost } from '@deepbuild/extension-host';
import { openRecord } from '@deepbuild/record';
import { openSupervisor } from '@deepbuild/supervisor';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));

export const ID = {
  replaces: '#2124.be9e7355',
  api: '#2124.ccb9c34a',
  promote: '#2124.e89ea48b',
  facts: '#2124.be21af28',
} as const;

const made: string[] = [];
const closing: { close(): Promise<void> }[] = [];

export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(`/tmp/dh2124-${tag}-`));
  made.push(dir);
  return dir;
}

export async function cleanup(): Promise<void> {
  for (const c of closing.splice(0).reverse()) await c.close();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export async function host(): Promise<ExtensionHost> {
  const dir = tempDir('host');
  const now = Date.now;
  const record = await openRecord({ path: join(dir, 'ledger.db'), now });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  closing.push(record, supervisor);
  const home = join(dir, 'home');
  mkdirSync(home);
  const trust = await openTrust({ record, now });
  const h = await openExtensionHost({ record, supervisor, trust, home, now, release: [] });
  closing.push(h);
  await h.ready();
  return h;
}

export function pkg(id: string, fields: Record<string, unknown>): string {
  const folder = tempDir('pkg');
  writeFileSync(join(folder, 'index.ts'), 'export default function (): void {}\n');
  const manifest: Record<string, unknown> = { id, version: '1.0.0', digest: '', ...fields };
  writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify(manifest));
  manifest.digest = packageDigest(folder);
  writeFileSync(join(folder, 'deepbuild.json'), JSON.stringify(manifest));
  return folder;
}

export interface Ran { code: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string }

export function run(args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}): Ran {
  const r = spawnSync(process.execPath, args, { cwd: options.cwd ?? REPO, env: options.env ?? process.env, encoding: 'utf8', timeout: 600_000, killSignal: 'SIGKILL', maxBuffer: 1 << 26 });
  return { code: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

export const shown = (r: Ran): string => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}\n--- stdout\n${r.stdout.slice(-4000)}\n--- stderr\n${r.stderr.slice(-4000)}`;

export const childEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST') && !key.startsWith('DEEP_') && !key.startsWith('CLAUDE') && key !== 'AI_AGENT' && key !== 'NODE_OPTIONS'));
