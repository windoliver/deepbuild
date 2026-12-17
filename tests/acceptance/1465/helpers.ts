import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const AC = { 1: '#1465.f6b5f7d7', 2: '#1465.5af09a8d', 3: '#1465.efb79680', 4: '#1465.a728efa9', 5: '#1465.be804db1' };
export const TABLE = 'crates/deep-app/pages.json';
export const INVENTORY = 'crates/deep-app/inventory.json';
export const PAGES_DIR = 'crates/deep-app/src/pages';
export const TEN = ['ask', 'session', 'project', 'first-launch', 'numbers', 'index', 'agents', 'wiki', 'decided', 'document'];
export const EMPTIES = ['nothing', 'reading', 'unreachable'];

export type Row = { name: string; title: string; area: string; issue?: number; reach?: string[]; empties?: Record<string, string> };

const made: string[] = [];

export const normalName = (name: string): string => name.trim().toLowerCase().replace(/[\s_]+/g, '-');
export const fileOf = (name: string): string => `${PAGES_DIR}/${normalName(name).replaceAll('-', '_')}.rs`;

export function tempRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'da1465-'));
  made.push(dir);
  return dir;
}

export function removeTempRoots(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function copyInto(root: string, paths: string[]): void {
  for (const path of paths) {
    const from = join(REPO, path);
    if (!existsSync(from)) continue;
    mkdirSync(dirname(join(root, path)), { recursive: true });
    cpSync(from, join(root, path), { recursive: true });
  }
}

export function copyApp(): string {
  const root = tempRoot();
  copyInto(root, ['crates/deep-app']);
  return root;
}

export function readTable(root: string): { pages: Row[] } {
  return JSON.parse(readFileSync(join(root, TABLE), 'utf8'));
}

export function writeTable(root: string, table: { pages: Row[] }): void {
  writeFileSync(join(root, TABLE), `${JSON.stringify(table, null, 2)}\n`);
}

export function rowNamed(table: { pages: Row[] }, name: string): Row {
  const row = table.pages.find((r) => normalName(r.name) === name);
  if (!row) throw new Error(`${TABLE} has no row named ${name}`);
  return row;
}

export function addPageLike(root: string, like: string, name: string, change: (row: Row) => Row = (row) => row): void {
  const table = readTable(root);
  const row = structuredClone(rowNamed(table, like));
  table.pages.push(change({ ...row, name, title: name.charAt(0).toUpperCase() + name.slice(1) }));
  writeTable(root, table);
  const cap = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);
  const text = readFileSync(join(root, fileOf(like)), 'utf8')
    .replaceAll(like.toUpperCase(), name.toUpperCase())
    .replaceAll(cap(like), cap(name))
    .replaceAll(like, name);
  writeFileSync(join(root, fileOf(name)), text);
}

export function run(args: string[], cwd = REPO): { status: number | null; out: string; fails: string[] } {
  const result = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', timeout: 120_000 });
  const out = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  return { status: result.status, out, fails: out.split('\n').filter((line) => line.startsWith('FAIL')) };
}

export const inventory = (root: string, ...flags: string[]) => run([join(REPO, 'scripts/app-inventory.mjs'), ...flags, '--root', root]);

export function inventoryRows(root: string): Record<string, unknown>[] {
  const file = JSON.parse(readFileSync(join(root, INVENTORY), 'utf8'));
  return Object.values(file).filter(Array.isArray).flat() as Record<string, unknown>[];
}

export function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: REPO, encoding: 'utf8' }).trim();
}

export function mergeBase(): string {
  const main = ['origin/main', 'main'].find((ref) => spawnSync('git', ['rev-parse', '--verify', '-q', ref], { cwd: REPO }).status === 0);
  if (!main) throw new Error('INCONCLUSIVE: no origin/main or main to take a merge base from');
  return git('merge-base', 'HEAD', main);
}

export function onMacOrInconclusive(what: string): void {
  if (process.platform !== 'darwin') throw new Error(`INCONCLUSIVE: ${what} needs the real app on macOS; this is ${process.platform}, so it is not run here`);
}
