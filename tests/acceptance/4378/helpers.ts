import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';
import { REPO, boundsOf, inconclusive, partsOf, show, type Line } from '../220/helpers.ts';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const AC = {
  1: 'AC1 #4378.ce0a4bfe',
  2: 'AC2 #4378.ea06b4d6',
  3: 'AC3 #4378.3c879526',
  4: 'AC4 #4378.db400cb3',
} as const;
export const TIMEOUT = 7_200_000;
export const KB = 1024;
export const EM = 16;
export const WAIT_MINUTES = '60';
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';

export const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');

export function cleanEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(GIT_|ACCEPTANCE_)/.test(key)) env[key] = value;
  return {
    ...env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES,
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
    ...extra,
  };
}

export interface Ran { status: number | null; stdout: string; stderr: string; error?: string }
export function run(command: string, args: readonly string[], o: { input?: string; timeout?: number; env?: Record<string, string> } = {}): Ran {
  const r = spawnSync(command, [...args], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: o.timeout ?? TIMEOUT, killSignal: 'SIGKILL', env: cleanEnv(o.env), ...(o.input !== undefined ? { input: o.input } : {}) });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', ...(r.error ? { error: r.error.message } : {}) };
}
export const tail = (r: Ran): string => tilde(`${r.error ?? ''}\n${r.stdout.slice(-1500)}\n${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n').slice(-2500)}`.trim());

export function repositoryFiles(): string[] {
  const r = run('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  expect(r.status, `git ls-files lists the repository's files: ${tail(r)}`).toBe(0);
  return [...new Set(r.stdout.split('\0').filter((p) => p !== '' && existsSync(join(REPO, p))))];
}

const RETIRED = (name: string): boolean => {
  const n = name.replace(/_/g, '-');
  return n === 'typst' || n === 'typst-layout' || n.startsWith('mitex') || n.startsWith('hayro') || n === 'ttf-parser';
};
export function retiredNamesIn(path: string, text: string): string[] {
  const names = new Set<string>();
  const lock = path.endsWith('Cargo.lock');
  for (const line of text.split('\n')) {
    const found = lock
      ? [/^\s*name\s*=\s*"([^"]+)"/.exec(line)?.[1], ...[...line.matchAll(/^\s*"([A-Za-z0-9_-]+)(?: [^"]*)?",?\s*$/g)].map((m) => m[1])]
      : [/^\s*"?([A-Za-z0-9_-]+)"?\s*(?:\.[A-Za-z0-9_.-]+)?\s*=/.exec(line)?.[1], ...[...line.matchAll(/\[(?:[^\]]*\.)?([A-Za-z0-9_-]+)\]/g)].map((m) => m[1]), ...[...line.matchAll(/(?:package|name)\s*=\s*"([^"]+)"/g)].map((m) => m[1])];
    for (const n of found) if (n && RETIRED(n)) names.add(n);
  }
  return [...names].sort();
}

export function toolFolderWasmBytes(dir: string): { files: string[]; bytes: number } {
  const files: string[] = [];
  const walk = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.wasm')) files.push(p); } };
  walk(dir);
  return { files: files.map((f) => relative(REPO, f)), bytes: files.reduce((s, f) => s + statSync(f).size, 0) };
}

export function granted(cls: 'build' | 'timed', argv: readonly string[], o: { input?: string; env?: Record<string, string> } = {}): Ran {
  const r = run(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), cls, '--wait', WAIT_MINUTES, '--', ...argv], o);
  if (/^INCONCLUSIVE no grant/m.test(r.stdout)) inconclusive(`no ${cls} grant within ${WAIT_MINUTES} minutes, so \`${tilde(argv.join(' '))}\` was not run`);
  return r;
}
export function leased(argv: readonly string[]): Ran {
  return run(join(REPO, 'scripts', 'lease'), argv);
}

export interface Readings { runs: number[]; idle: (number | null)[]; loads: { start: number; end: number }[]; counts: number[]; fingerprint?: Line; bad: string | null }
export function measured(args: readonly string[]): Readings {
  const r = granted('timed', [process.execPath, join(HERE, 'measure.ts'), ...args]);
  const last = r.stdout.trim().split('\n').reverse().find((l) => l.startsWith('{'));
  expect(r.status === 0 && last !== undefined, `measure.ts ${args[0]} ran under a timed grant: ${tail(r)}`).toBe(true);
  const readings = JSON.parse(last!) as Readings;
  expect(readings.bad, `measure.ts ${args[0]}: every timed answer is the real thing`).toBeNull();
  return readings;
}
export async function judged(limit: number, readings: Readings, what: string): Promise<void> {
  const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as { judgeLimit: (o: unknown) => Line };
  const verdict = bench.judgeLimit({ limit, runs: readings.runs, fingerprint: readings.fingerprint, loads: readings.loads, idle: readings.idle });
  const said = `${what}: five runs ${readings.runs.map((v) => v.toFixed(4)).join(', ')} ms (${readings.counts.join(', ')} readings each) against ${limit} ms; idle cores ${JSON.stringify(readings.idle)}; ${String(verdict['status'])}${verdict['reason'] ? `: ${String(verdict['reason'])}` : ''}`;
  console.log(`#4378 ${said}`);
  if (verdict['status'] === 'FAIL') expect.fail(`FAIL: ${tilde(said)}`);
  if (verdict['status'] !== 'PASS') inconclusive(tilde(said));
}

export interface Ink { width: number; height: number; baseline: number; glyphs: number; parts: Map<string, [number, number, number, number]> }
export function inkOf(svg: string | Buffer, probe: Line, what: string): Ink {
  const { parts } = partsOf(svg);
  expect(parts.length, `${what}: the SVG has part groups`).toBeGreaterThan(0);
  const boxes = new Map<string, [number, number, number, number]>();
  for (const p of parts) {
    const b = boundsOf(p.subs);
    expect(b, `${what}: the part ${p.source} draws something`).not.toBeNull();
    boxes.set(p.id, b!);
  }
  const all = [...boxes.values()];
  const x0 = Math.min(...all.map((b) => b[0]));
  const y0 = Math.min(...all.map((b) => b[1]));
  const x1 = Math.max(...all.map((b) => b[2]));
  const y1 = Math.max(...all.map((b) => b[3]));
  expect(typeof probe['baseline'] === 'number' && typeof probe['glyphs'] === 'number', `${what}: the probe has baseline and glyphs: ${show(probe)}`).toBe(true);
  return {
    width: x1 - x0, height: y1 - y0, baseline: (probe['baseline'] as number) - y0, glyphs: probe['glyphs'] as number,
    parts: new Map([...boxes].map(([id, b]) => [id, [b[0] - x0, b[1] - y0, b[2] - x0, b[3] - y0]])),
  };
}
export function inkDifferences(got: Ink, want: Ink, tol: number, what: string): string[] {
  const out: string[] = [];
  const off = (name: string, g: number, w: number) => { if (!(Math.abs(g - w) <= tol)) out.push(`${what}: ${name} is ${g.toFixed(3)} u, the reference ${w.toFixed(3)} u (off by ${Math.abs(g - w).toFixed(3)} > ${tol} u)`); };
  if (got.glyphs !== want.glyphs) out.push(`${what}: ${got.glyphs} glyphs, the reference ${want.glyphs}`);
  off('the ink width', got.width, want.width);
  off('the ink height', got.height, want.height);
  off('the baseline below the ink top', got.baseline, want.baseline);
  for (const [id, w] of want.parts) {
    const g = got.parts.get(id);
    if (!g) { out.push(`${what}: no part ${id}; parts ${JSON.stringify([...got.parts.keys()])}`); continue; }
    ['left', 'top', 'right', 'bottom'].forEach((edge, k) => off(`part ${id}'s ${edge} edge`, g[k]!, w[k]!));
  }
  return out;
}

export function useShow(profile: 'debug' | 'release'): () => string {
  const args = ['cargo', 'build', '--locked', ...(profile === 'release' ? ['--release'] : []), '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
  let error = 'not built';
  beforeAll(() => {
    const r = leased(args);
    error = r.status === 0 ? '' : tail(r);
  }, TIMEOUT);
  return () => {
    expect(error, `deep-show builds: scripts/lease ${args.join(' ')}`).toBe('');
    return join(resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target'), profile, 'deep-show');
  };
}

const made: string[] = [];
export function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), 'deep-4378-'));
  made.push(dir);
  return dir;
}
afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
export function writeJson(dir: string, name: string, value: unknown): string {
  const path = join(dir, name);
  writeFileSync(path, `${JSON.stringify(value)}\n`);
  return path;
}
export const readJson = (path: string): Line => JSON.parse(readFileSync(path, 'utf8')) as Line;
export function storeFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else out.push(relative(dir, p)); } };
  if (existsSync(dir)) walk(dir);
  return out.sort();
}
