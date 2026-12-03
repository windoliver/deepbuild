import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from '@deepbuild/contracts';
import { expect } from 'vitest';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const BASE = '5a45d96cc89c09b0e96d56ed1e0c06e44b970d4a';
export const MINUTE = 60_000;

export const AC1 = 'AC1 #4408.519ac6d6';
export const AC2 = 'AC2 #4408.3c9cd2e2';
export const AC3 = 'AC3 #4408.a8d3a38a';
export const AC4 = 'AC4 #4408.7b862eb9';

export const HOOK_ITEM = 'claude.hooks';
export const HUB_ITEM = 'hub.socket';
export const IN_SCOPE: readonly string[] = [HOOK_ITEM, HUB_ITEM];

export type Obj = { [key: string]: unknown };
export type Item = { item: string; agent: string; code: string; level: string; evidence: string; fix: string };
export type Run = { status: number | null; stdout: string; stderr: string };

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
export const said = (v: unknown, n = 600): string => (JSON.stringify(v) ?? String(v)).slice(0, n);
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

export type Home = { tmp: string; home: string; pids: string; env: NodeJS.ProcessEnv; settings: string; userJson: string; root: string; record: string };

export function makeHome(): Home {
  const tmp = realpathSync(mkdtempSync('/tmp/dd4408-'));
  const home = join(tmp, 'h');
  const node = join(tmp, 'node');
  const pids = join(tmp, 'pids');
  mkdirSync(home);
  mkdirSync(node);
  symlinkSync(process.execPath, join(node, 'node'));
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  const launcher = join(tmp, 'launcher');
  writeFileSync(launcher, `#!${process.execPath}
const { spawn } = require('node:child_process'); const fs = require('node:fs');
const text = fs.readFileSync(process.argv[2], 'utf8');
const plist = /<key>ProgramArguments<\\/key>\\s*<array>([\\s\\S]*?)<\\/array>/.exec(text);
const argv = plist
  ? [...plist[1].matchAll(/<string>([\\s\\S]*?)<\\/string>/g)].map((m) => m[1].replace(/&amp;/g, '&'))
  : [.../^ExecStart=(.*)$/m.exec(text)[1].matchAll(/"((?:[^"\\\\]|\\\\.)*)"/g)].map((m) => m[1].replace(/\\\\(.)/g, '$1'));
const child = spawn(argv[0], argv.slice(1), { detached: true, stdio: 'ignore' });
fs.appendFileSync(${JSON.stringify(pids)}, child.pid + '\\n'); child.unref();
`);
  chmodSync(launcher, 0o755);
  writeFileSync(join(node, 'claude'), '#!/bin/sh\ncase "$1" in --version) echo "2.0.0 (Claude Code)"; exit 0 ;; esac\nexit 1\n');
  chmodSync(join(node, 'claude'), 0o755);
  const installer = join(tmp, 'installer.sh');
  writeFileSync(installer, '#!/bin/sh\necho "the fixture installs no agent" >&2\nexit 1\n');
  const env: NodeJS.ProcessEnv = { HOME: home, PATH: `${node}:/usr/bin:/bin`, SHELL: '/bin/sh', DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm'), DEEP_HUB_TEST_INSTALLER: installer, XDG_CONFIG_HOME: join(home, '.config'), DEEP_HUB_LAUNCHER: launcher };
  const root = join(home, '.deepbuild');
  return { tmp, home, pids, env, settings: join(home, '.claude', 'settings.json'), userJson: join(home, '.claude.json'), root, record: join(root, 'claude-hooks.json') };
}

export function deep(h: Home, ...args: string[]): Run {
  const r: SpawnSyncReturns<string> = spawnSync(process.execPath, ['--no-warnings', CLI, ...args], { env: h.env, cwd: h.tmp, encoding: 'utf8', timeout: 4 * MINUTE });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

export function setUp(h: Home): void {
  if (!existsSync(CLI)) blocked(`${CLI} is not built`);
  const setup = deep(h, 'setup');
  if (setup.status !== 0) blocked(`deep setup exited ${setup.status} in the fixture home: ${setup.stderr.slice(0, 600)}`);
  if (!existsSync(h.record)) blocked(`deep setup wrote no ${h.record}`);
}

export const itemLines = (text: string): Item[] => text.split('\n').flatMap((line) => {
  const t = line.trim();
  if (!t.startsWith('{')) return [];
  try { const v: unknown = JSON.parse(t); return isDoctorItem(v) ? [v] : []; } catch { return []; }
});

export function isDoctorItem(v: unknown): v is Item {
  return isObj(v) && typeof v.item === 'string' && typeof v.code === 'string' && typeof v.level === 'string' && typeof v.evidence === 'string' && typeof v.fix === 'string';
}

export function doctorJson(h: Home): { run: Run; items: Item[] } {
  const run = deep(h, 'doctor', '--json');
  return { run, items: itemLines(run.stdout) };
}

export const itemOf = (items: readonly Item[], name: string): Item | undefined => items.find((i) => i.item === name);
export const failing = (items: readonly Item[]): string[] => items.filter((i) => i.level === 'fail').map((i) => i.item);
export const undecided = (items: readonly Item[]): string[] => items.filter((i) => i.code === 'not_checked' || i.code === 'statusline_shadowed').map((i) => i.item);
export const tableExit = (items: readonly Item[]): number => (failing(items).length ? 1 : undecided(items).length ? 3 : 0);

function hookCommandsIn(file: string): Set<string> {
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
  const commands = new Set<string>();
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (isObj(v)) for (const [k, x] of Object.entries(v)) { if (k === 'command' && typeof x === 'string') commands.add(x); else walk(x); }
  };
  walk(isObj(parsed) ? parsed.hooks : undefined);
  return commands;
}

export function ourHookCommands(h: Home): Set<string> {
  const commands = hookCommandsIn(h.record);
  if (!commands.size) blocked(`${h.record} names no hook command`);
  return commands;
}

export function removeOurHookEntries(h: Home): void {
  const ours = ourHookCommands(h);
  const settings: unknown = JSON.parse(readFileSync(h.settings, 'utf8'));
  if (!isObj(settings) || !isObj(settings.hooks)) return blocked(`${h.settings} holds no hooks after setup`);
  const hooks: Obj = {};
  for (const [event, groups] of Object.entries(settings.hooks)) {
    const kept = (Array.isArray(groups) ? groups : []).flatMap((g: unknown) => {
      if (!isObj(g) || !Array.isArray(g.hooks)) return [g];
      const rest = g.hooks.filter((e: unknown) => !(isObj(e) && typeof e.command === 'string' && ours.has(e.command)));
      return rest.length ? [{ ...g, hooks: rest }] : [];
    });
    if (kept.length) hooks[event] = kept;
  }
  writeFileSync(h.settings, `${JSON.stringify({ ...settings, hooks }, null, 2)}\n`);
}

export function ourHookEntriesPresent(h: Home): boolean {
  const present = hookCommandsIn(h.settings);
  return [...ourHookCommands(h)].every((c) => present.has(c));
}

export function startedPids(h: Home): number[] {
  return existsSync(h.pids) ? readFileSync(h.pids, 'utf8').split('\n').filter(Boolean).map(Number) : [];
}

export function stopHub(h: Home): void {
  const stop = deep(h, 'hub', 'stop');
  if (stop.status !== 0) blocked(`deep hub stop exited ${stop.status} in the fixture home: ${stop.stderr.slice(0, 600)}`);
}

function processesWithHome(home: string): number[] {
  if (process.platform !== 'linux') return [];
  return readdirSync('/proc').filter((d) => /^\d+$/.test(d)).map(Number).filter((pid) => {
    if (pid === process.pid) return false;
    try { return readFileSync(`/proc/${pid}/environ`, 'latin1').split('\0').includes(`HOME=${home}`); } catch { return false; }
  });
}

export function tearDown(h: Home): void {
  for (const pid of new Set([...startedPids(h), ...processesWithHome(h.home)])) try { process.kill(pid, 'SIGTERM'); } catch { continue; }
  rmSync(h.tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

export function agentFiles(h: Home): string[] {
  const files: string[] = [];
  const walk = (p: string): void => {
    if (!existsSync(p)) return;
    const s = lstatSync(p);
    if (s.isDirectory()) for (const name of readdirSync(p)) walk(join(p, name));
    else files.push(p);
  };
  walk(join(h.home, '.claude'));
  walk(h.userJson);
  walk(join(h.home, '.codex'));
  walk(join(h.home, '.config'));
  walk(join(h.root, 'config.json'));
  walk(h.record);
  return files.sort();
}

export function snapshot(files: readonly string[]): Record<string, string> {
  return Object.fromEntries(files.map((f) => {
    const s = statSync(f);
    return [f, `${createHash('sha256').update(readFileSync(f)).digest('hex')} ${s.mtimeMs}`];
  }));
}

export function jsonValues(stdout: string): unknown[] {
  try { return [JSON.parse(stdout)]; } catch { return stdout.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l) as unknown); }
}

export function doctorItemsIn(values: readonly unknown[]): Item[] {
  const found: Item[] = [];
  const walk = (v: unknown): void => {
    if (isDoctorItem(v)) found.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (isObj(v)) Object.values(v).forEach(walk);
  };
  values.forEach(walk);
  return found;
}

export function fixListsIn(values: readonly unknown[]): unknown[] {
  const found: unknown[] = [];
  const walk = (v: unknown): void => {
    if (isDoctorItem(v)) return;
    if (Array.isArray(v)) v.forEach(walk);
    else if (isObj(v)) for (const [k, x] of Object.entries(v)) { if (/fix/i.test(k) && Array.isArray(x)) found.push(...x); else walk(x); }
  };
  values.forEach(walk);
  return found;
}

export function schemaProblems(item: Item): unknown {
  const held = validate('doctor.item@1', { code: item.code, level: item.level, evidence: item.evidence, fix: item.fix });
  return held.ok ? undefined : held.issues;
}

export const actionLines = (fixRun: Run, ...doctorRuns: Run[]): string[] => {
  const known = new Set(doctorRuns.flatMap((r) => `${r.stdout}\n${r.stderr}`.split('\n').map((l) => l.trim())));
  return `${fixRun.stdout}\n${fixRun.stderr}`.split('\n').map((l) => l.trim()).filter((l) => l && !known.has(l));
};

export function judgeCleanExit(what: string, status: number | null, items: readonly Item[], baselineFailing: readonly string[]): void {
  const inScopeBad = items.filter((i) => IN_SCOPE.includes(i.item) && i.level !== 'ok');
  expect(inScopeBad, `${what}: the items --fix repairs still read not ok`).toEqual([]);
  const newFailures = failing(items).filter((n) => !baselineFailing.includes(n));
  expect(newFailures, `${what}: items failing that did not fail right after deep setup`).toEqual([]);
  const outOfScope = [...new Set([...failing(items), ...undecided(items)])].filter((n) => !IN_SCOPE.includes(n));
  if (!outOfScope.length) {
    expect(status, `${what}: every item is healthy, so the exit is 0`).toBe(0);
    return;
  }
  expect(status, `${what}: the standard table's exit for its own items`).toBe(tableExit(items));
  inconclusive(`${what} exited ${status}; exit 0 cannot be judged on this machine, where ${outOfScope.join(', ')} fail or are not checked, out of --fix's scope (they read so right after deep setup)`);
}
