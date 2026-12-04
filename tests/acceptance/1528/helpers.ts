import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { verdict } from '../../../packages/verdicts/src/index.ts';
import type { ClaimCheck, ClaimInput, Run, Verdict } from '../../../packages/verdicts/src/index.ts';
import type { CheckContext, CheckResult } from '../../../packages/conformance/src/index.ts';
import type { ExposureResult, ExposureSpec } from '../../../packages/checks-exposure/src/index.ts';

type Exposure = typeof import('../../../packages/checks-exposure/src/index.ts');
export const exposure = (): Promise<Exposure> => import('../../../packages/checks-exposure/src/index.ts');

export const criterion = (text: string): string =>
  `#1528.${createHash('sha256').update(text.trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 8)} ${text}`;

const children: ChildProcess[] = [];
const dirs: string[] = [];
const clusters: { bin: string; data: string }[] = [];
afterAll(() => {
  for (const c of children) if (c.exitCode === null && c.signalCode === null) c.kill('SIGTERM');
  for (const p of clusters) {
    try { execFileSync(join(p.bin, 'pg_ctl'), ['-D', p.data, '-m', 'fast', '-w', 'stop'], { stdio: 'ignore' }); } catch {}
  }
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
const tempDir = (): string => {
  const d = mkdtempSync(join(tmpdir(), 'dx1528-'));
  dirs.push(d);
  return d;
};

export type Variant = 'fixed' | 'backwards' | 'shared-rows' | 'secret-in-script' | 'secret-in-map' | 'no-signin' | 'static';
export interface App { address: string; seen(): Promise<{ method: string; path: string; cookie: boolean }[]> }

const APP = fileURLToPath(new URL('./fixtures/app.mjs', import.meta.url));

export async function startApp(variant: Variant): Promise<App> {
  const child = spawn(process.execPath, [APP, variant], { stdio: ['ignore', 'pipe', 'inherit'] });
  children.push(child);
  const port = await new Promise<number>((resolve, reject) => {
    let out = '';
    child.stdout!.on('data', (d: Buffer) => {
      out += d.toString();
      if (out.includes('\n')) resolve(Number(out.split('\n')[0]));
    });
    child.once('exit', (code) => reject(new Error(`the fixture app exited ${code} before it listened`)));
  });
  const address = `http://127.0.0.1:${port}`;
  return { address, seen: async () => (await (await fetch(`${address}/__seen`)).json()) as { method: string; path: string; cookie: boolean }[] };
}

const STATIC_ROUTES = [
  { method: 'GET', path: '/' },
  { method: 'GET', path: '/app.js' },
  { method: 'GET', path: '/app.js.map' },
];
const PUBLIC = ['/', '/app.js', '/app.js.map'];

export function appSpec(app: App): ExposureSpec {
  return {
    kind: 'exposure', runner: 'exposure', inputs: [], depth: 'integration', oracle: 'code', contract: null,
    address: app.address,
    routes: [
      ...STATIC_ROUTES,
      { method: 'GET', path: '/api/logs' },
      { method: 'GET', path: '/api/logs/1' },
      { method: 'GET', path: '/api/logs/2' },
      { method: 'PATCH', path: '/api/logs/1' },
      { method: 'PATCH', path: '/api/logs/2' },
    ],
    public: [...PUBLIC],
    pages: ['/'],
    signIn: { path: '/signin' },
    accounts: [{ user: 'ana', password: 'test-only-ana' }, { user: 'ben', password: 'test-only-ben' }],
    rows: [{ table: 'logs', route: '/api/logs/1', owner: 'ana' }, { table: 'logs', route: '/api/logs/2', owner: 'ben' }],
    postgres: null,
  };
}

export function staticSpec(app: App): ExposureSpec {
  return {
    kind: 'exposure', runner: 'exposure', inputs: [], depth: 'integration', oracle: 'code', contract: null,
    address: app.address, routes: [...STATIC_ROUTES], public: [...PUBLIC], pages: ['/'],
    signIn: null, accounts: [], rows: [], postgres: null,
  };
}

export const context = (): CheckContext => ({ checkout: tempDir(), deadline: Date.now() + 120_000, now: () => Date.now() });

export async function runExposure(spec: ExposureSpec): Promise<ExposureResult> {
  return await (await exposure()).exposureFill().run(spec, context());
}

export const shown = (r: ExposureResult): string =>
  `run ${r.outcome}; steps: ${(r.steps ?? []).map((s) => `${s.step}=${s.outcome}`).join(', ') || '(none)'}; failures: ${r.failures.map((f) => `${f.assertion ? '(assertion) ' : ''}${f.message}`).join(' | ') || '(none)'}`;

export const messagesOf = (r: CheckResult): string[] => r.failures.map((f) => f.message);

const HEAD = 'c'.repeat(40);
const ENV = { os: 'test' };
const T0 = 1_764_633_600_000;
const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

export function judge(result: CheckResult, spec: ExposureSpec): Verdict {
  const check = 'check:exposure';
  const run: Run = {
    run: 'run:exposure', check, claim: 'claim:1528', commit: HEAD, digest: `d1:${sha256(check)}`,
    environment: { ...ENV }, tools: {}, outcome: result.outcome, started: T0, ended: T0 + 1, tests_run: result.testsRun,
    reads: [...result.read],
    failures: result.failures.map((f) => ({ test: f.test, message: f.message, cause: 'change:work', frames: [{ file: f.file, line: f.line }], covers: [], case: null })),
    evidence: [], kept: true,
    ...(result.outcome === 'missing' ? { missing: { cause: result.failures.map((f) => f.message).join('; ') || 'missing', owner: 'you', since: T0 } } : {}),
  };
  const c: ClaimCheck = {
    check, digest: `d1:${sha256(check)}`, source: 'definition', depth: 'integration', proof: 'test_run', covers: ['R1'],
    environment: { ...ENV }, tools: {}, oracle: spec.oracle,
  };
  const claim: ClaimInput = {
    claim: 'claim:1528', agent: 'session:agent', repo: 'repo:work', task: 'task:1528', commit: HEAD,
    requirements: [{ req: 'R1', depth: 'integration', oracle: 'code', on_base: 'passes' }],
    checks: [c], runs: [run], changes: [], waivers: [], now: T0 + 2,
  };
  return verdict(claim);
}

const postgresBin = (): string => {
  const given = process.env.DEEP_TEST_POSTGRES_BIN;
  if (given && existsSync(join(given, 'pg_ctl'))) return given;
  const found = (process.env.PATH ?? '').split(delimiter).find((d) => d && existsSync(join(d, 'pg_ctl')) && existsSync(join(d, 'initdb')) && existsSync(join(d, 'psql')));
  if (!found) throw new Error('BLOCKED: no PostgreSQL here: put initdb, pg_ctl and psql on PATH or name their folder in DEEP_TEST_POSTGRES_BIN');
  return found;
};
const freePort = (): Promise<number> => new Promise((resolve, reject) => {
  const s = createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => {
    const port = (s.address() as { port: number }).port;
    s.close(() => resolve(port));
  });
});

export interface Postgres { url(database: string): string; sql(database: string, text: string): string }

export async function startPostgres(): Promise<Postgres> {
  const bin = postgresBin();
  const dir = tempDir();
  const data = join(dir, 'data');
  const port = await freePort();
  execFileSync(join(bin, 'initdb'), ['-D', data, '-U', 'deep', '--auth=trust', '--no-sync'], { stdio: 'ignore' });
  execFileSync(join(bin, 'pg_ctl'), ['-D', data, '-l', join(dir, 'log'), '-o', `-k ${dir} -p ${port} -c listen_addresses=127.0.0.1`, '-w', 'start'], { stdio: 'ignore' });
  clusters.push({ bin, data });
  const sql = (database: string, text: string): string =>
    execFileSync(join(bin, 'psql'), ['-h', '127.0.0.1', '-p', String(port), '-U', 'deep', '-d', database, '-v', 'ON_ERROR_STOP=1', '-At', '-c', text], { encoding: 'utf8' });
  return { url: (database) => `postgres://deep@127.0.0.1:${port}/${database}`, sql };
}
