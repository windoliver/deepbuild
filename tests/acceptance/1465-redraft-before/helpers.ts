import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const AC = { 1: '#1465.f6b5f7d7', 2: '#1465.5af09a8d', 5: '#1465.be804db1' };
export const TABLE = 'crates/deep-app/pages.json';
export const INVENTORY = 'crates/deep-app/inventory.json';
export const PAGES_DIR = 'crates/deep-app/src/pages';

export type Row = { name: string; title?: string; area?: string; issue?: number; reach?: string[]; empties?: Record<string, string> };
export type Table = { pages: Row[] };

const made: string[] = [];

export const normalName = (name: string): string => name.trim().toLowerCase().replace(/[\s_]+/g, '-');
export const fileOf = (name: string): string => `${PAGES_DIR}/${normalName(name).replaceAll('-', '_')}.rs`;

export function removeTempRoots(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function copyApp(): string {
  const root = mkdtempSync(join(tmpdir(), 'da1465b-'));
  made.push(root);
  mkdirSync(join(root, 'crates'), { recursive: true });
  cpSync(join(REPO, 'crates/deep-app'), join(root, 'crates/deep-app'), { recursive: true });
  return root;
}

export function tableWithDecided(root: string): Table {
  expect(existsSync(join(root, TABLE)), `the table of pages ${TABLE}`).toBe(true);
  const table = JSON.parse(readFileSync(join(root, TABLE), 'utf8')) as Table;
  expect(Array.isArray(table.pages), `${TABLE}'s pages list`).toBe(true);
  expect(table.pages.filter((row) => normalName(row.name) === 'decided'), `${TABLE}'s row named decided`).toHaveLength(1);
  expect(existsSync(join(root, fileOf('decided'))), `decided's one file ${fileOf('decided')}`).toBe(true);
  return table;
}

export function decidedRow(table: Table): Row {
  return table.pages.find((row) => normalName(row.name) === 'decided') as Row;
}

export function writeTable(root: string, table: Table): void {
  writeFileSync(join(root, TABLE), `${JSON.stringify(table, null, 2)}\n`);
}

export function addPlantedLikeDecided(root: string, change: (row: Row) => Row = (row) => row): void {
  const table = tableWithDecided(root);
  table.pages.push(change({ ...structuredClone(decidedRow(table)), name: 'planted', title: 'Planted' }));
  writeTable(root, table);
  const text = readFileSync(join(root, fileOf('decided')), 'utf8')
    .replaceAll('DECIDED', 'PLANTED')
    .replaceAll('Decided', 'Planted')
    .replaceAll('decided', 'planted');
  writeFileSync(join(root, fileOf('planted')), text);
}

export function inventory(root: string, ...flags: string[]): { status: number | null; out: string; fails: string[] } {
  const result = spawnSync(process.execPath, [join(REPO, 'scripts/app-inventory.mjs'), ...flags, '--root', root], { cwd: REPO, encoding: 'utf8', timeout: 120_000 });
  const out = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  return { status: result.status, out, fails: out.split('\n').filter((line) => line.startsWith('FAIL')) };
}

export function checkAfterRegenerating(root: string): ReturnType<typeof inventory> {
  inventory(root);
  return inventory(root, '--check');
}

export function inventoryRows(root: string): Record<string, unknown>[] {
  const file = JSON.parse(readFileSync(join(root, INVENTORY), 'utf8'));
  return Object.values(file).filter(Array.isArray).flat() as Record<string, unknown>[];
}
