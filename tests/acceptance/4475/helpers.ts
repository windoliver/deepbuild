import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { d1Digest } from '../../../packages/contracts/src/index.ts';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';
import { openWorld as openOn, type World } from './world.ts';

export { admit, hubStart, homeOf, message, versionAnswer, type World } from './world.ts';

for (const key of Object.keys(process.env)) if (key.startsWith('DEEP_') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || key.startsWith('ANTHROPIC_') || key === 'AI_AGENT') delete process.env[key];
const made: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(`/tmp/dh4475-${tag}-`));
  made.push(dir);
  return dir;
}
const HOME = tempDir('home');
process.env.HOME = HOME;
process.env.XDG_CACHE_HOME = join(HOME, '.cache');
mkdirSync(process.env.XDG_CACHE_HOME, { recursive: true });

export const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const LEVEL = { type: 'object', properties: { n: { type: 'integer' } }, required: ['n'], additionalProperties: false };
export const levelOf = (id: string): string => `ext.${id.slice(id.indexOf('/') + 1)}.level@1`;

const worlds: World[] = [];
export async function openWorld(dir = tempDir('w')): Promise<World> {
  const w = await reopen(dir);
  await w.host.ready();
  return w;
}
export async function reopen(dir: string): Promise<World> {
  const w = await openOn(dir);
  worlds.push(w);
  return w;
}

const PIECE = `import { readFileSync } from 'node:fs';
import process from 'node:process';

const spec = JSON.parse(readFileSync(new URL('./spec.json', import.meta.url), 'utf8'));
const strict = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

export default async function (deep: any): Promise<void> {
  for (const name of spec.provides) await deep.provide(name, 'reading', spec.schema, async () => ({ n: 1 }));
  for (const name of spec.uses) await deep.use(name);
  await deep.registerAction('ext.' + spec.plugin + '.version', { declares: 'read', reads: [], input: strict({}), output: strict({ value: { type: 'string' } }) }, async () => ({ value: spec.version }));
  if (spec.crashes) {
    const conformance = await deep.record.query({ kinds: ['session.start'] }).then(() => false, (e: any) => String(e?.message ?? e).includes('nothing reaches'));
    if (!conformance) {
      await new Promise((resolve) => setTimeout(resolve, spec.delayMs));
      process.exit(70);
    }
  }
}
`;
export interface PieceSpec { id: string; version?: string; provides?: string[]; uses?: string[]; replaces?: string[]; crashes?: { afterMs: number } }
export function piece(o: PieceSpec): string {
  const dir = tempDir(`pkg-${o.id.replace('/', '-')}`);
  const plugin = o.id.slice(o.id.indexOf('/') + 1);
  const version = o.version ?? '1.0.0';
  writeFileSync(join(dir, 'index.ts'), PIECE);
  writeFileSync(join(dir, 'spec.json'), JSON.stringify({ plugin, version, schema: LEVEL, provides: o.provides ?? [], uses: o.uses ?? [], crashes: o.crashes !== undefined, delayMs: o.crashes?.afterMs ?? 0 }));
  const manifest: Record<string, unknown> = {
    id: o.id, version, digest: '',
    requires: { preview: ['deep.provide', 'deep.use', 'deep.registerAction', 'deep.record.query'] },
    actions: [`ext.${plugin}.version`],
    access: { words: ['record'] },
    ...(o.provides?.length ? { provides: o.provides.map((i) => ({ interface: i, kind: 'reading', minor: 0, schema: LEVEL, digests: { 0: d1Digest(LEVEL) } })) } : {}),
    ...(o.uses?.length ? { uses: o.uses.map((i) => ({ interface: i, minor: 0, digest: d1Digest(LEVEL), schema: LEVEL })) } : {}),
    ...(o.replaces ? { replaces: o.replaces } : {}),
  };
  const file = join(dir, 'deepbuild.json');
  writeFileSync(file, JSON.stringify(manifest, null, 2));
  writeFileSync(file, JSON.stringify({ ...manifest, digest: packageDigest(dir) }, null, 2));
  return dir;
}

export interface Committed { id: string; version: string; folder: string; digest: string }
export function committed(home: string): Committed[] {
  const file = join(home, 'extensions', 'installed.json');
  if (!existsSync(file)) return [];
  const entries = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Committed>;
  return Object.values(entries).map((e) => ({ id: e.id, version: e.version, folder: e.folder, digest: e.digest }));
}

export function cycleIn(entries: Committed[]): string[] | null {
  const manifests = entries.map((e) => ({ id: e.id, m: JSON.parse(readFileSync(join(e.folder, 'deepbuild.json'), 'utf8')) as { provides?: { interface: string }[]; uses?: { interface: string }[] } }));
  const next = new Map(manifests.map(({ id, m }) => [id, manifests.filter((o) => o.id !== id && (o.m.provides ?? []).some((p) => (m.uses ?? []).some((u) => u.interface === p.interface))).map((o) => o.id)]));
  const walk = (at: string, path: string[]): string[] | null => {
    if (path.includes(at)) return [...path.slice(path.indexOf(at)), at];
    for (const to of next.get(at) ?? []) {
      const found = walk(to, [...path, at]);
      if (found) return found;
    }
    return null;
  };
  for (const { id } of manifests) {
    const found = walk(id, []);
    if (found) return found;
  }
  return null;
}

const CHILD = fileURLToPath(new URL('./child.ts', import.meta.url));
export function intact(e: Committed): boolean {
  return existsSync(join(e.folder, 'deepbuild.json')) && packageDigest(e.folder) === e.digest;
}

const HOOKS = fileURLToPath(new URL('./ts-hooks.ts', import.meta.url));
export interface Child { lines: string[]; exit: Promise<{ code: number | null; signal: NodeJS.Signals | null }>; line(prefix: string, ms: number): Promise<string>; kill(): void }
const children: Child[] = [];
export function child(args: string[]): Child {
  const proc = spawn(process.execPath, ['--no-warnings', '--conditions=development', '--import', HOOKS, CHILD, ...args], { stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
  const lines: string[] = [];
  let err = '';
  let buffer = '';
  proc.stdout.setEncoding('utf8').on('data', (chunk: string) => {
    buffer += chunk;
    for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) { lines.push(buffer.slice(0, at)); buffer = buffer.slice(at + 1); }
  });
  proc.stderr.setEncoding('utf8').on('data', (chunk: string) => { err = `${err}${chunk}`.slice(-4000); });
  const exit = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((done) => proc.once('exit', (code, signal) => done({ code, signal })));
  let ended = false;
  void exit.then(() => { ended = true; });
  const c: Child = {
    lines, exit,
    line: async (prefix, ms) => {
      const end = Date.now() + ms;
      for (;;) {
        const found = lines.find((l) => l.startsWith(prefix) || l.startsWith('FAILED'));
        if (found?.startsWith('FAILED')) throw Error(`the child host failed: ${found}\n${err}`);
        if (found) return found;
        if (ended) throw Error(`the child host exited before printing ${prefix}: ${lines.join('\n')}\n${err}`);
        if (Date.now() > end) throw Error(`timed out after ${ms} ms waiting for the child host to print ${prefix}: ${lines.join('\n')}\n${err}`);
        await sleep(10);
      }
    },
    kill: () => { if (!ended && proc.pid) try { process.kill(proc.pid, 'SIGKILL'); } catch { ended = true; } },
  };
  children.push(c);
  return c;
}

afterAll(async () => {
  for (const c of children.splice(0)) { c.kill(); await Promise.race([c.exit, sleep(5_000)]); }
  for (const w of worlds.splice(0)) await Promise.race([w.close(), sleep(30_000)]);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);
