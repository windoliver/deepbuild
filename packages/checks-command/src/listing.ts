// The tests a run file holds, listed apart from the run: a Vitest, Jest or node:test file read from its source here, with no
// tool and none of the checkout's config or setup, and a Python file listed by the runner's pytest plugin from its
// source by pytest's default rules. Each is a test a default run of the file runs: a call the source itself skips,
// marks todo, makes conditional or names at run time isn't listed, nor, in a file that focuses some (.only, fit), one it doesn't focus. A listed test the run never ran was left out by
// something other than its source, and the run can't pass, unless the check's own command left it out.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Socket } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isControl } from './controls.js';

/** `names`: a node:test test's suites' names and its own, which its report gives it by, at its line. */
export interface Listed { test: string; file: string; line: number; tagged: boolean; names?: string[] }
/** A test the run ran; `line`, where the report gives it, is the line of its call. */
export interface Seen { test: string; file: string | null; line?: number }
/** A test the tool reports it left out, and the filter that did it (pytest's deselection and collection patterns). */
export interface Left { test: string; file: string; filter: string }
/** A value the check's command gives an option that chooses tests. */
export interface Filter { option: string; value: string }

const listings = new Map<string, { source: string; result: Listed[] }>();
const LISTINGS = 1024;
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const PROGRAM = process.platform === 'win32' ? 'deep-js-list.exe' : 'deep-js-list';
export class Unbuilt extends Error { }

function program(): string {
  const beside = fileURLToPath(new URL(`./${PROGRAM}`, import.meta.url));
  if (existsSync(beside)) return beside;
  try {
    const pkg = createRequire(join(ROOT, 'package.json')).resolve(`@deepbuild/deep-hook-${process.platform}-${process.arch}/package.json`);
    const shipped = join(dirname(pkg), 'bin', PROGRAM);
    if (existsSync(shipped)) return shipped;
  } catch { }
  const built = ['release', 'debug'].map((p) => join(ROOT, 'target', p, PROGRAM)).filter((p) => existsSync(p));
  if (!built.length) throw Error(`no deep-js-list is built under ${join(ROOT, 'target')}; run cargo build -p deep-js-list first`);
  return built.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]!;
}

interface Asked { resolve: (line: string) => void; reject: (error: Error) => void }
let lister: { child: ChildProcessWithoutNullStreams; asked: Asked[]; held: string } | undefined;

function started(): NonNullable<typeof lister> {
  if (lister) return lister;
  let path: string;
  try { path = program(); } catch (error) { throw new Unbuilt((error as Error).message); }
  const child = spawn(path, [], { stdio: ['pipe', 'pipe', 'pipe'] });
  const own = { child, asked: [] as Asked[], held: '' };
  let said = '';
  const end = (error: Error): void => {
    if (lister === own) lister = undefined;
    for (const a of own.asked.splice(0)) a.reject(error);
  };
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    own.held += chunk;
    for (let at = own.held.indexOf('\n'); at >= 0; at = own.held.indexOf('\n')) {
      const line = own.held.slice(0, at);
      own.held = own.held.slice(at + 1);
      own.asked.shift()?.resolve(line);
    }
    if (!own.asked.length) idle(own.child);
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => { said = (said + chunk).slice(-2000); });
  child.on('error', (error) => end(error));
  child.on('close', (code, signal) => end(Error(`deep-js-list ended (${code ?? signal})${said ? `: ${said.trim()}` : ''}`)));
  child.stdin.on('error', () => { });
  idle(child);
  return (lister = own);
}

const pipes = (child: ChildProcessWithoutNullStreams): Socket[] => [child.stdout, child.stderr] as unknown[] as Socket[];

function idle(child: ChildProcessWithoutNullStreams): void {
  child.unref();
  for (const pipe of pipes(child)) pipe.unref();
}

function ask(header: string, ...parts: string[]): Promise<string> {
  const own = started();
  own.child.ref();
  for (const pipe of pipes(own.child)) pipe.ref();
  return new Promise((resolve, reject) => {
    own.asked.push({ resolve, reject });
    own.child.stdin.write(`${header} ${parts.map((p) => Buffer.byteLength(p)).join(' ')}\n${parts.join('')}`);
  });
}

/**
 * The tests of a Vitest, Jest or node:test file `file`, from its `source`: each `test` or `it` call with a literal
 * name and a body, at the top of the file or of a `describe` callback's body, named as the tool names it (its suites
 * joined by `joiner`), with its own name as `leaf` for node:test. `focus`: whether a focused test runs alone, which
 * node:test leaves to the command (`--test-only`); by default, whenever the file focuses one.
 */
export async function listSource(source: string, file: string, joiner: string, how: { node?: boolean; focus?: boolean } = {}): Promise<Listed[]> {
  // A file run again unchanged is listed once: the listing is its source's, its name's and the options' alone.
  const key = `${file}\0${joiner}\0${how.node ?? ''}\0${how.focus ?? ''}`;
  const kept = listings.get(key);
  if (kept?.source === source) return kept.result;
  const result = JSON.parse(await ask(`list ${how.node ? 1 : 0} ${how.focus === undefined ? 2 : how.focus ? 1 : 0}`, file, joiner, source)) as Listed[];
  // A file a control was planted in holds its run's draw, so no other run's source is equal to it.
  if (isControl(source)) return result;
  listings.delete(key);
  if (listings.size >= LISTINGS) listings.delete(listings.keys().next().value!);
  listings.set(key, { source, result });
  return result;
}

/** Whether a Vitest file's source focuses a test or suite of its own, by a call at its top or in a suite's body (`.only`, `{ only: true }`): Vitest then runs that file's focused tests alone. A focus set any other way, as in a loop, isn't seen. */
export async function focusesTests(source: string, file: string): Promise<boolean> {
  if (!/\.only\b|\bonly\s*:/.test(source)) return false;
  return (await ask('focuses', file, source)) === 'true';
}

/** A run's name for a listed test: its own, or one of its parametrized cases (pytest's `test_x[1]`). */
const runs = (listed: Listed, test: string): boolean => test === (listed.names?.at(-1) ?? listed.test) || test.startsWith(`${listed.test}[`);
/** A test name pattern: node:test's `/source/flags` form, else the whole value as the source; null when it isn't one. */
function patternOf(f: Filter): RegExp | null {
  const literal = f.option.startsWith('--test-') ? /^\/(.*)\/([a-z]*)$/s.exec(f.value) : null;
  try { return literal ? new RegExp(literal[1]!, literal[2]) : new RegExp(f.value); } catch { return null; }
}
/** What node:test matches its patterns against: the test's own name, each of its suites', and each one's full name. */
const nodeNames = (names: string[]): string[] => [...names, ...names.map((_, i) => names.slice(0, i + 1).join(' '))];

/** The lines a command's `file:line` places (Vitest's) give a listed test's file, or null when none names it. */
function linesOf(listed: Listed, filters: Filter[]): number[] | null {
  const lines = filters.flatMap((f) => {
    const place = f.option === 'place' ? /^(?:\.\/)?(.+):(\d+)$/.exec(f.value) : null;
    return place && (listed.file === place[1] || listed.file.endsWith(`/${place[1]}`)) ? [Number(place[2])] : [];
  });
  return lines.length ? lines : null;
}

/**
 * The listed tests the run never ran (passed, failed, or for node:test reported skipped), but those the check's own
 * command left out: by a name pattern it gives (`-t`, `--testNamePattern`) the test's name doesn't match, by
 * node:test's patterns (none of its `--test-name-pattern`s matching, or a `--test-skip-pattern` matching, any of its
 * names), by a `--tags-filter` where the test carries tags, by a `file:line` of the test's file at another line, or
 * by a filter `named` holds that the tool reports left it out (a pytest node id among them).
 */
export function unrun(listed: Listed[], ran: Seen[], left: Left[], filters: Filter[], named: (filter: string) => boolean): Listed[] {
  const patterns = (...options: string[]): RegExp[] => filters.filter((f) => options.includes(f.option)).flatMap((f) => patternOf(f) ?? []);
  const names = patterns('-t', '--testNamePattern');
  const nodeIn = patterns('--test-name-pattern');
  const nodeOut = patterns('--test-skip-pattern');
  const tags = filters.some((f) => f.option === '--tags-filter');
  // A listed test is looked for only among the runs and leavings of its own file.
  const leftIn = byFile(left);
  const chosen = (l: Listed): boolean => {
    if (!l.names) return !names.some((p) => !p.test(l.test));
    const all = nodeNames(l.names);
    return (!nodeIn.length || nodeIn.some((p) => all.some((n) => p.test(n)))) && !nodeOut.some((p) => all.some((n) => p.test(n)));
  };
  // The tests that ran, by file and by name; and those that could be a listed test's parametrized cases (`test_x[1]`)
  // by the name before their first `[`, which is the listed test's own name, or the start of it where that holds a `[`.
  const base = (test: string): string => test.slice(0, test.indexOf('['));
  const ranBy = new Map<string | null, { byName: Map<string, Seen[]>; cases: Map<string, Seen[]> }>();
  const push = (into: Map<string, Seen[]>, key: string, r: Seen): void => { const same = into.get(key); if (same) same.push(r); else into.set(key, [r]); };
  for (const r of ran) {
    let same = ranBy.get(r.file);
    if (!same) ranBy.set(r.file, (same = { byName: new Map(), cases: new Map() }));
    push(same.byName, r.test, r);
    if (r.test.includes('[')) push(same.cases, base(r.test), r);
  }
  const ranListed = (l: Listed): boolean => {
    const same = ranBy.get(l.file);
    if (!same) return false;
    const at = (r: Seen): boolean => r.line === undefined || r.line === l.line;
    return (same.byName.get(l.names?.at(-1) ?? l.test)?.some(at) ?? false)
      || (same.cases.get(l.test.includes('[') ? base(l.test) : l.test)?.some((r) => runs(l, r.test) && at(r)) ?? false);
  };
  return listed.filter((l) => !ranListed(l)
    && chosen(l) && !(tags && l.tagged) && !linesOf(l, filters)?.every((n) => n !== l.line)
    && !leftIn.get(l.file)?.some((x) => (runs(l, x.test) || l.test.startsWith(`${x.test}::`)) && named(x.filter)));
}
/** Runs or leavings grouped by the file each names. */
function byFile<T extends { file: string | null }>(items: T[]): Map<string | null, T[]> {
  const by = new Map<string | null, T[]>();
  for (const item of items) {
    const group = by.get(item.file);
    if (group) group.push(item);
    else by.set(item.file, [item]);
  }
  return by;
}
