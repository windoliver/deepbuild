import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SUITE = dirname(fileURLToPath(import.meta.url));
export const REPO = realpathSync(join(SUITE, '..', '..', '..'));
export const MIN = 60_000;
export const BUILD_MS = 90 * MIN;

export const ID = {
  typos: '#1467.ba7859f5',
  initials: '#1467.6fd80eec',
  limits: '#1467.3a64203c',
  exact: '#1467.23d4fa01',
  recency: '#1467.f0279fc4',
  budget: '#1467.41fa94ba',
} as const;

export const ISSUE_ENTRIES = ['Open Settings', 'Open Sessions', 'Show Changes', 'Read Now'] as const;

export function blocked(why: string): never {
  throw new Error(`BLOCKED: ${why}`);
}

const tail = (text: string | null | undefined, most = 4000): string => String(text ?? '').trim().slice(-most);

function toolEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PATH: [process.env.PATH ?? '/usr/bin:/bin', join(homedir(), '.cargo', 'bin')].join(delimiter),
    CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0',
    CARGO_TERM_COLOR: 'never',
  };
}

function tool(command: string, args: string[], minutes: number, env: NodeJS.ProcessEnv = toolEnv()): SpawnSyncReturns<string> {
  const ran = spawnSync(command, args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 28, timeout: minutes * MIN, killSignal: 'SIGKILL' });
  if (ran.error) blocked(`${command} ${args.slice(0, 3).join(' ')} did not finish: ${ran.error.message}`);
  if (ran.signal) blocked(`${command} ${args.slice(0, 3).join(' ')} was stopped by ${ran.signal}`);
  return ran;
}

const folders: string[] = [];
export function folder(): string {
  const made = realpathSync(mkdtempSync(join(tmpdir(), 'dh1467-')));
  folders.push(made);
  return made;
}
export function tidy(): void {
  for (const made of folders.splice(0)) rmSync(made, { recursive: true, force: true });
  built.clear();
}

export const LIBRARY = [
  'build', '--locked', '-p', 'deep-app', '--lib', '--message-format=json',
  '--config', 'profile.dev.package.deep-app.opt-level=3',
  '--config', 'profile.dev.package.deep-app.debug-assertions=false',
  '--config', 'profile.dev.package.deep-app.overflow-checks=false',
];

interface Library { rlib: string; deps: string; native: string[] }
let library: Library | undefined;

function deepAppLibrary(): Library {
  if (library) return library;
  const cargo = tool('cargo', LIBRARY, 80);
  if (cargo.status !== 0) blocked(`cargo ${LIBRARY.join(' ')} failed, so no ranker was built:\n${tail(cargo.stderr)}`);
  let rlib: string | undefined;
  const native = new Set<string>();
  for (const line of cargo.stdout.split('\n')) {
    if (!line.startsWith('{')) continue;
    let message: { reason?: string; manifest_path?: string; target?: { name?: string; kind?: string[] }; filenames?: string[]; linked_paths?: string[] };
    try {
      message = JSON.parse(line) as typeof message;
    } catch {
      continue;
    }
    if (message.reason === 'build-script-executed') for (const path of message.linked_paths ?? []) native.add(path);
    if (message.reason !== 'compiler-artifact' || message.target?.name !== 'deep_app') continue;
    if (!String(message.manifest_path).endsWith('/crates/deep-app/Cargo.toml')) continue;
    rlib = message.filenames?.find((path) => path.endsWith('.rlib'));
  }
  if (!rlib || !existsSync(rlib)) blocked(`cargo ${LIBRARY.join(' ')} named no library file for deep-app, so no ranker was built`);
  const deps = basename(dirname(rlib)) === 'deps' ? dirname(rlib) : join(dirname(rlib), 'deps');
  library = { rlib, deps, native: [...native] };
  return library;
}

export function mergeBase(): string {
  const ran = tool('git', ['merge-base', 'HEAD', 'origin/main'], 1);
  if (ran.status !== 0) blocked(`git merge-base HEAD origin/main failed: ${tail(ran.stderr)}`);
  return ran.stdout.trim();
}

export function mergeBaseRank(commit: string): string {
  const ran = tool('git', ['show', `${commit}:crates/deep-app/src/commands.rs`], 1);
  if (ran.status !== 0) blocked(`git show ${commit}:crates/deep-app/src/commands.rs failed: ${tail(ran.stderr)}`);
  const start = /^pub fn rank<'a>\(/m.exec(ran.stdout);
  if (!start) blocked(`the merge base ${commit} has no pub fn rank in crates/deep-app/src/commands.rs`);
  const end = ran.stdout.indexOf('\n}\n', start.index);
  if (end < 0) blocked(`the merge base ${commit}'s pub fn rank has no closing brace at the line's start`);
  return ran.stdout.slice(start.index, end + 3);
}

export type Side = 'branch' | 'base';
const built = new Map<string, string>();

export function rankerBinary(withMergeBase: boolean): string {
  const key = withMergeBase ? 'base' : 'branch';
  const known = built.get(key);
  if (known) return known;
  const lib = deepAppLibrary();
  const made = folder();
  const executable = join(made, 'ranker');
  const env = toolEnv();
  const cfg: string[] = [];
  if (withMergeBase) {
    const commit = mergeBase();
    const file = join(made, 'merge_base_rank.rs');
    writeFileSync(file, mergeBaseRank(commit));
    env.DEEP1467_MERGE_BASE_RANK = file;
    cfg.push('--cfg', 'merge_base');
  }
  const rustc = tool(process.env.RUSTC ?? 'rustc', [
    '--edition', '2021', '--crate-name', 'acceptance_1467_ranker', '-C', 'opt-level=3', '-C', 'debuginfo=0', '-o', executable,
    '-L', `dependency=${lib.deps}`, ...lib.native.flatMap((path) => ['-L', path]), '--extern', `deep_app=${lib.rlib}`, ...cfg,
    join(SUITE, 'ranker.rs'),
  ], 20, env);
  if (rustc.status !== 0 || !existsSync(executable)) blocked(`tests/acceptance/1467/ranker.rs doesn't build against deep_app::commands::rank (README: The surface)${withMergeBase ? ' with the merge base\'s rank beside it' : ''}:\n${tail(rustc.stderr)}`);
  built.set(key, executable);
  return executable;
}

export interface Asked {
  entries: readonly string[];
  recent?: readonly string[];
  queries: readonly string[];
  side?: Side;
}

function lineSafe(text: string): string {
  if (/[\t\n\r]/.test(text)) throw new Error(`a name or query here holds no tab or line break: ${JSON.stringify(text)}`);
  return text;
}

function talk(binary: string, lines: string[]): Record<string, unknown>[] {
  const ran = spawnSync(binary, [], { input: `${lines.join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 10 * MIN, killSignal: 'SIGKILL' });
  if (ran.error || ran.signal || ran.status !== 0) throw new Error(`the ranker stopped (${ran.error?.message ?? ran.signal ?? `exit ${ran.status}`}):\n${tail(ran.stderr)}`);
  const replies = ran.stdout.split('\n').filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown>);
  const refused = replies.find((reply) => 'error' in reply);
  if (refused) throw new Error(`the ranker refused a line: ${String(refused.error)}`);
  return replies;
}

const fed = (entries: readonly string[], recent: readonly string[]): string[] => [
  ...entries.map((name) => `entry\t${lineSafe(name)}`),
  ...recent.map((name) => `recent\t${lineSafe(name)}`),
];

export function ranked({ entries, recent = [], queries, side = 'branch' }: Asked): Record<string, string[]> {
  const replies = talk(rankerBinary(side === 'base'), [...fed(entries, recent), ...queries.map((q) => `rank\t${side}\t${lineSafe(q)}`)]);
  const out: Record<string, string[]> = {};
  queries.forEach((q, at) => {
    out[q] = (replies[at]?.names as string[] | undefined) ?? [];
  });
  return out;
}

export interface Timed { side: Side; query: string; ns: number; hits: number; first: string | null }

export function timed(entries: readonly string[], keystrokes: readonly { side: Side; query: string }[]): Timed[] {
  const replies = talk(rankerBinary(true), [...fed(entries, []), ...keystrokes.map(({ side, query }) => `time\t${side}\t${lineSafe(query)}`)]);
  return keystrokes.map(({ side, query }, at) => {
    const reply = replies[at] ?? {};
    return { side, query, ns: Number(reply.ns), hits: Number(reply.hits), first: (reply.first as string | null | undefined) ?? null };
  });
}

export const table = (entries: readonly string[], recent: readonly string[], got: Record<string, string[]>): string =>
  [`over ${entries.join(', ')}${recent.length ? `, recently used ${recent.join(', ')}` : ''}:`, ...Object.entries(got).map(([q, names]) => `  ${JSON.stringify(q)} → ${names.length ? names.join(' | ') : '(nothing)'}`)].join('\n');

const VERBS = ['Open', 'Show', 'Close', 'Find', 'Rename', 'Archive', 'Copy', 'Move', 'Pin', 'Mute', 'Export', 'Import', 'Toggle', 'Start', 'Stop', 'Review', 'Approve', 'Merge', 'Split', 'Fold', 'Filter', 'Sort', 'Clear', 'Reload', 'Read', 'Send', 'Hide', 'Focus', 'Zoom', 'Compare'];
const NOUNS = ['Settings', 'Sessions', 'Changes', 'Notes', 'Branches', 'Projects', 'Pages', 'Panels', 'Windows', 'Logs', 'Records', 'Builds', 'Tests', 'Files', 'Folders', 'Agents', 'Budgets', 'Costs', 'Screens', 'Charts', 'Prices', 'Alerts', 'Messages', 'Threads', 'Commits', 'Reviews', 'Drafts', 'Tasks', 'Readings', 'Sources'];
const QUALIFIERS = ['All', 'Recent', 'Pinned', 'Open', 'Closed', 'Shared', 'Local', 'Failed', 'Quiet', 'Next', 'Previous', 'New'];
const PAGES = ['Stock', 'Session', 'Project', 'Repo', 'Branch', 'File', '文件', 'หน้า'];
const VALUES = ['NVDA', 'AAPL', 'AMD', 'TSMC', 'main', 'release', 'shop', 'billing', '打开会话', '提示缓存', 'การตั้งค่า', 'Größe'];

export function tenThousandEntries(count = 10_000): string[] {
  let seed = 1467;
  const next = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!;
  const names = new Set<string>([...ISSUE_ENTRIES, 'Changes Shown']);
  while (names.size < count) {
    const shape = next();
    if (shape < 0.3) names.add(`${pick(PAGES)}: ${pick(VALUES)}${next() < 0.7 ? ` ${Math.floor(next() * 1000)}` : ''}`);
    else if (shape < 0.65) names.add(`${pick(VERBS)} ${pick(QUALIFIERS)} ${pick(NOUNS)}`);
    else names.add(`${pick(VERBS)} ${pick(NOUNS)} ${pick(NOUNS)} ${Math.floor(next() * 100)}`);
  }
  return [...names];
}
