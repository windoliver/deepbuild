import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { expect } from 'vitest';
import { asks, CLI, NODE, yes, type Outcome, type Ran, type World } from '../1731/helpers.ts';
import { CC0, writePack, type Asset } from '../1820/pack.ts';
import { bytes, installOrBlock, type Req, type Route, type Scoped } from '../1820/scope/world.ts';
import { job, until } from '../1820-redraft-3525/helpers.ts';

export type Ask = Awaited<ReturnType<typeof asks>>[number];
export interface Served { pack: string; version: string; asset: Asset; route?: Omit<Route, 'body'> }
export interface Mark { asks: number; log: number }

export const listedAsset = (path: string, size: number): Asset => {
  const body = bytes(`5765-${path}`, size);
  return { path, listed: body, served: body, size, license: CC0 };
};
export const MISMATCH_MARKER = 'PLANTED-MISMATCH-5765';
export const mismatchedAsset = (path: string, size: number): Asset => ({
  ...listedAsset(path, size),
  served: Buffer.concat([Buffer.from(MISMATCH_MARKER), bytes(`5765-${path}#served`, size - MISMATCH_MARKER.length)]),
});

export const routeOf = (p: Served): string => `/${p.pack}/${p.asset.path}`;
export const packArgs = (p: Served) => ({ op: 'fetch', pack: `${p.pack}@${p.version}`, asset: p.asset.path });
export const requestsTo = (w: Scoped, mark: Mark, p: Served): Req[] => w.srv.since(mark.log).filter((r) => r.path === routeOf(p));
export const rangeStart = (r: Req): number => Number(/bytes=(\d+)-/.exec(r.range ?? '')?.[1] ?? 0);
export const askLines = (raised: Ask[]): string => raised.map((a) => `${a.handle} ${a.kind}: ${String(a.data.question ?? a.text).slice(0, 300)}`).join(' | ') || 'none';

export async function servePack(w: Scoped, p: Served): Promise<void> {
  w.srv.routes.set(routeOf(p), { body: p.asset.served, ...p.route });
  await installOrBlock(w, writePack(join(w.tmp, p.pack.replace('/', '-')), w.srv.host, p.pack, p.version, [p.asset]));
}

export async function markRecord(w: Scoped, step: string): Promise<Mark> {
  const held = await asks(w);
  const byKind: Record<string, number> = {};
  for (const a of held) byKind[a.kind] = (byKind[a.kind] ?? 0) + 1;
  console.log(`before ${step}: the record holds ${held.length} asks ${JSON.stringify(byKind)}`);
  return { asks: held.length, log: w.srv.log.length };
}
export const raisedNaming = async (w: World, mark: Mark, name: string): Promise<Ask[]> => (await asks(w)).slice(mark.asks).filter((a) => a.text.includes(name));

export async function fetchAfterYes(w: Scoped, p: Served, mark: Mark): Promise<{ outcome: Outcome; raised: Ask[] }> {
  const args = packArgs(p);
  const first = await job(w, args);
  if (first.value.status !== 'held') return { outcome: first, raised: await raisedNaming(w, mark, p.pack) };
  const ask = (await raisedNaming(w, mark, p.pack)).find((a) => a.kind === 'authority');
  expect(ask, `${p.asset.path} of ${p.pack} is held, and no authority ask names ${p.pack}: ${first.text.slice(0, 600)}`).toBeDefined();
  expect((await yes(w, ask!)).code, `your yes to ${ask!.handle}`).toBe(0);
  return { outcome: await until(w, args), raised: await raisedNaming(w, mark, p.pack) };
}

export function deep(w: World, args: string[]): Promise<Ran> {
  return new Promise((resolve) => {
    const env: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(process.env)) if (!/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT|NODE_OPTIONS|NODE_EXTRA_CA_CERTS)/.test(k)) env[k] = v;
    const child = spawn(NODE, [CLI, ...args], { cwd: w.work, env: { ...env, HOME: w.home, XDG_CONFIG_HOME: join(w.home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), 300_000);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}
