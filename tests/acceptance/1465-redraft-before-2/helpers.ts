import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const AC1 = '#1465.f6b5f7d7';
export const AC2 = '#1465.5af09a8d';
export const AC5 = '#1465.be804db1';
export const TABLE = 'crates/deep-app/pages.json';
export const INVENTORY = 'crates/deep-app/inventory.json';
export const PAGES_DIR = 'crates/deep-app/src/pages';

export type Row = { name: string; title: string; area: string; issue?: number; reach?: string[]; empties?: Record<string, string> };
export type Table = { pages: Row[] };

const made: string[] = [];

export const normalName = (name: string): string => name.trim().toLowerCase().replace(/[\s_]+/g, '-');
export const fileOf = (name: string): string => `${PAGES_DIR}/${normalName(name).replaceAll('-', '_')}.rs`;

export function removeTempRoots(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function copyApp(): string {
  const root = mkdtempSync(join(tmpdir(), 'da1465r2-'));
  made.push(root);
  mkdirSync(dirname(join(root, 'crates/deep-app')), { recursive: true });
  cpSync(join(REPO, 'crates/deep-app'), join(root, 'crates/deep-app'), { recursive: true });
  return root;
}

export function expectTable(root: string): Table {
  expect(existsSync(join(root, TABLE)), `the table of pages ${TABLE} is in the app`).toBe(true);
  const table = JSON.parse(readFileSync(join(root, TABLE), 'utf8'));
  expect(Array.isArray(table?.pages), `${TABLE} holds {"pages": [...]}`).toBe(true);
  return table as Table;
}

export function expectRow(table: Table, name: string): Row {
  const row = table.pages.find((r) => normalName(r.name) === name);
  expect(row, `${TABLE} has a row named ${name}`).toBeDefined();
  return row as Row;
}

export function expectPageFile(root: string, name: string): void {
  expect(existsSync(join(root, fileOf(name))), `${name}'s one file ${fileOf(name)} is in the app`).toBe(true);
}

export function writeTable(root: string, table: Table): void {
  writeFileSync(join(root, TABLE), `${JSON.stringify(table, null, 2)}\n`);
}

export function addPageLike(root: string, like: string, name: string, change: (row: Row) => Row = (row) => row): void {
  const table = expectTable(root);
  const row = structuredClone(expectRow(table, like));
  expectPageFile(root, like);
  table.pages.push(change({ ...row, name, title: name.charAt(0).toUpperCase() + name.slice(1) }));
  writeTable(root, table);
  const cap = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);
  const text = readFileSync(join(root, fileOf(like)), 'utf8')
    .replaceAll(like.toUpperCase(), name.toUpperCase())
    .replaceAll(cap(like), cap(name))
    .replaceAll(like, name);
  writeFileSync(join(root, fileOf(name)), text);
}

export function inventory(root: string, ...flags: string[]): { status: number | null; out: string; fails: string[] } {
  const result = spawnSync(process.execPath, [join(REPO, 'scripts/app-inventory.mjs'), ...flags, '--root', root], { cwd: REPO, encoding: 'utf8', timeout: 120_000 });
  const out = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  return { status: result.status, out, fails: out.split('\n').filter((line) => line.startsWith('FAIL')) };
}

export function checkAfterRegenerating(root: string) {
  inventory(root);
  return inventory(root, '--check');
}

export function inventoryRows(root: string): Record<string, unknown>[] {
  expect(existsSync(join(root, INVENTORY)), `${INVENTORY} was written`).toBe(true);
  const file = JSON.parse(readFileSync(join(root, INVENTORY), 'utf8'));
  return Object.values(file).filter(Array.isArray).flat() as Record<string, unknown>[];
}

export function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: REPO, encoding: 'utf8' }).trim();
}

export function mergeBase(): string {
  const main = ['origin/main', 'main'].find((ref) => spawnSync('git', ['rev-parse', '--verify', '-q', ref], { cwd: REPO }).status === 0);
  expect(main, 'an origin/main or main to take a merge base from').toBeDefined();
  return git('merge-base', 'HEAD', main as string);
}
