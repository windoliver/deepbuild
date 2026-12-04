import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, onTestFinished } from 'vitest';

export const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const twins = join(root, 'tests/acceptance/1830-redraft-4609/twins');
export const benchmarkUrl = pathToFileURL(join(root, 'scripts/benchmark.mjs')).href;
const lintScript = join(root, 'scripts/loads-lint.mjs');

export const SCOPE: ReadonlyArray<{ suite: string; original: string; redraft: string }> = [
  ...['103', '124', '148', '149', '166', '262'].map(whole),
  { suite: '311/redraft-ac12', original: 'tests/acceptance/311/redraft-ac12/', redraft: 'tests/acceptance/311-redraft-1830/' },
  ...['365', '417', '465'].map(whole),
  { suite: '568/judge.test.mjs', original: 'tests/acceptance/568/judge.test.mjs', redraft: 'tests/acceptance/568-redraft-1830/' },
  whole('761'),
  { suite: '1018/redraft-ac6', original: 'tests/acceptance/1018/redraft-ac6/', redraft: 'tests/acceptance/1018-redraft-1830/' },
  ...['1098', '1425', '1427', '268', '968'].map(whole),
];
function whole(suite: string) {
  return { suite, original: `tests/acceptance/${suite}/`, redraft: `tests/acceptance/${suite}-redraft-1830/` };
}

export const show = (result: SpawnSyncReturns<string>): string =>
  `exit ${result.status}${result.signal ? ` (${result.signal})` : ''}${result.error ? ` (${result.error.message})` : ''}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`;

export const lanes = async (): Promise<any> => import(pathToFileURL(join(root, 'scripts/lanes.mjs')).href);

export function scratch(prefix = 'deep-1830-4609-'): string {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

export function checkout(): string {
  const directory = scratch();
  cpSync(join(root, 'scripts'), join(directory, 'scripts'), { recursive: true });
  mkdirSync(join(directory, 'tests/acceptance'), { recursive: true });
  return directory;
}

const SCRIPT = /\.(?:ts|mts|js|mjs)$/;
export const TEST_FILE = /\.test\.(?:ts|mts|js|mjs)$/;

export function scriptFiles(path: string): string[] {
  const full = join(root, path);
  if (!existsSync(full)) return [];
  if (!statSync(full).isDirectory()) return [path];
  const walk = (directory: string): string[] => readdirSync(directory).flatMap((name) => {
    const entry = join(directory, name);
    if (statSync(entry).isDirectory()) return name === 'node_modules' || name === 'target' ? [] : walk(entry);
    return SCRIPT.test(name) ? [relative(root, entry)] : [];
  });
  return walk(full);
}

export function copyScripts(path: string, to: string): string[] {
  const files = scriptFiles(path);
  for (const file of files) {
    mkdirSync(dirname(join(to, file)), { recursive: true });
    copyFileSync(join(root, file), join(to, file));
  }
  return files;
}

export interface Lint {
  result: SpawnSyncReturns<string>;
  fails: string[];
  noIdle: string[];
  passes: number;
  output: string;
}

export function lint(at?: string): Lint {
  expect(existsSync(lintScript), 'scripts/loads-lint.mjs is missing: no lint over tests/acceptance finds a judgeLimit call that gives no loads').toBe(true);
  const result = spawnSync(process.execPath, [lintScript, ...(at === undefined ? [] : ['--root', at])], { cwd: root, encoding: 'utf8', timeout: 600_000, maxBuffer: 64 * 1024 * 1024 });
  const output = show(result);
  const lines = result.stdout.split('\n').map((line) => line.trimEnd());
  const fails: string[] = [];
  const noIdle: string[] = [];
  for (const line of lines.filter((candidate) => candidate.startsWith('FAIL'))) {
    const match = /^FAIL loads: (.+?:\d+): (.+)$/.exec(line);
    const form = match?.[2] === 'judgeLimit gives no loads' ? fails : match && /\bidle\b/.test(match[2]!) ? noIdle : null;
    expect(form, `a FAIL line neither "FAIL loads: <path>:<line>: judgeLimit gives no loads" nor "FAIL loads: <path>:<line>: ..." naming idle: ${line}\n${output}`).not.toBeNull();
    form!.push(match![1]!);
  }
  return { result, fails, noIdle, passes: lines.filter((line) => line === 'PASS loads').length, output };
}

export function idleLinesUnder(lint: Lint, path: string): void {
  for (const line of lint.noIdle) expect(path.endsWith('/') ? line.startsWith(path) : line.startsWith(`${path}:`), `the lint names idle only for ${path}'s calls, which give loads: ${line}\n${lint.output}`).toBe(true);
}

export function listsNoneWithoutLoads(lint: Lint, what: string): void {
  expect(lint.fails, `${what}: the lint lists no judgeLimit call that gives no loads:\n${lint.output}`).toEqual([]);
  if (lint.noIdle.length === 0) {
    expect(lint.passes, `${what}: one PASS loads line:\n${lint.output}`).toBe(1);
    expect(lint.result.status, lint.output).toBe(0);
  } else {
    expect(lint.passes, `${what}: no PASS line beside a call that gives no idle:\n${lint.output}`).toBe(0);
    expect(lint.result.status, lint.output).toBe(1);
  }
}

export function latestRedraft(redrafted: Record<string, string>, original: string): string {
  let folder = redrafted[original];
  expect(folder, `redrafted maps ${original} to its blind redraft`).toBeTypeOf('string');
  for (const seen = new Set<string>(); !seen.has(folder!);) {
    seen.add(folder!);
    const next = Object.entries(redrafted).find(([path]) => path.startsWith(folder!))?.[1];
    if (!next || !existsSync(join(root, next))) break;
    folder = next;
  }
  return folder!;
}
