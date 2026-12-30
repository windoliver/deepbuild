import { spawnSync } from 'node:child_process';
import { accessSync, constants, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
export const SKILL_ON_DISK = join(REPO, 'skills', 'deepbuild-canvas', 'SKILL.md');
export const MERGE_BASE_SKILL = join(HERE, 'fixtures', 'merge-base-SKILL.md');
const DETAILS = ['name', 'type', 'unit', 'range', 'default'] as const;

const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const shown = (v: unknown): string => (JSON.stringify(v) ?? 'nothing').slice(0, 300);
const scratch: string[] = [];
const scratchDir = (tag: string): string => {
  const dir = mkdtempSync(join(tmpdir(), `deep-3829-c3d-${tag}-`));
  scratch.push(dir);
  return dir;
};

const cargoEnv = (): NodeJS.ProcessEnv => ({
  ...process.env,
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
});
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
const runnable = (path: string): boolean => {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
};

function builtDeepShow(): { path: string; error: string } {
  const supplied = process.env['DEEP_BIN_DIR'];
  if (supplied !== undefined) {
    const path = join(resolve(supplied), 'deep-show');
    return { path, error: runnable(path) ? '' : `DEEP_BIN_DIR holds no deep-show to run at ${path}` };
  }
  const r = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: REPO, env: cargoEnv(), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const path = join(targetDir(), 'debug', 'deep-show');
  if (r.error) return { path, error: `cargo could not start: ${r.error.message}` };
  if (r.status !== 0) {
    const told = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Locking|Updating/.test(l));
    return { path, error: `cargo build --locked --bin deep-show failed:\n${told.join('\n').slice(-4000)}` };
  }
  return { path, error: runnable(path) ? '' : `cargo built no deep-show at ${path}` };
}

export function useDeepShow(): () => string {
  let built = { path: '', error: 'deep-show was not built before the test' };
  // deadline: a cold build of the full deep-show on a loaded machine; a build that never ends fails the file instead of hanging it
  beforeAll(() => { built = builtDeepShow(); }, 7_200_000);
  afterAll(() => {
    for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
  });
  return () => {
    expect(built.error, 'the full deep-show builds and runs').toBe('');
    return built.path;
  };
}

interface DumpedField { [key: string]: Json }

export function dumpedKinds(bin: string): Map<string, DumpedField[]> {
  const dir = scratchDir('dump');
  const r = spawnSync(bin, ['kinds', '--dump', dir], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  expect(r.status, `deep-show kinds --dump exits 0: ${(r.stdout ?? '').slice(0, 600)} ${(r.stderr ?? '').slice(-600)}`).toBe(0);
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  expect(files.length, `deep-show kinds --dump writes one dump: ${files.join(', ')}`).toBe(1);
  const dump = JSON.parse(readFileSync(join(dir, files[0]!), 'utf8')) as JsonObject;
  expect(dump['format'], 'the core dump is a kinds.dump@1').toBe('kinds.dump@1');
  const registries = Array.isArray(dump['registries']) ? dump['registries'].filter(isObject) : [];
  const kinds = registries.find((registry) => registry['name'] === 'kind@1');
  expect(kinds, 'the core dump holds the kind@1 registry').toBeDefined();
  const entries = Array.isArray(kinds!['entries']) ? kinds!['entries'].filter(isObject) : [];
  return new Map(entries.map((e) => [String(e['name']), Array.isArray(e['fields']) ? e['fields'].filter(isObject) : []]));
}

function kindsSection(skill: string): string[] {
  const lines = skill.split('\n');
  const from = lines.findIndex((l) => /^## Kinds\b/.test(l));
  if (from < 0) return [];
  const to = lines.findIndex((l, i) => i > from && /^## /.test(l));
  return lines.slice(from + 1, to < 0 ? undefined : to);
}

export function kindsListedIn(skill: string, kinds: ReadonlySet<string>): string[] {
  const named = kindsSection(skill).join('\n').match(/\b[a-z][a-z0-9_.]*[a-z0-9_]@\d+\b/g) ?? [];
  return [...new Set(named)].filter((name) => kinds.has(name));
}

function fieldsAtTopLevel(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(' || c === '{' || c === '[') depth++;
    else if (c === ')' || c === '}' || c === ']') depth--;
    else if (depth === 0 && c === ';' && text[i + 1] === ' ') {
      out.push(text.slice(from, i));
      from = i + 2;
      i++;
    }
  }
  out.push(text.slice(from));
  return out;
}

export function fieldNamesBySkillKind(skill: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let inKinds = false;
  for (const line of kindsSection(skill)) {
    if (line.startsWith('### ')) inKinds = line === '### kind@1';
    if (!inKinds) continue;
    const entry = /^- ([a-z][a-z0-9_.]*[a-z0-9_]@\d+)(?: \([^)]*\))?: (.*)$/.exec(line);
    if (!entry) continue;
    out.set(entry[1]!, fieldsAtTopLevel(entry[2]!).map((field) => /^(\S+?)(?=: | = |$)/.exec(field)?.[1] ?? field));
  }
  return out;
}

export function fieldLinesOf(bin: string, kinds: string[]): Map<string, JsonObject[] | string> {
  const calls = kinds.map((kind) => ({ call: 'deep_kinds', op: 'field', path: kind }));
  const input = `${JSON.stringify({ evidence: scratchDir('ev'), calls })}\n`;
  const r = spawnSync(bin, ['run'], {
    cwd: REPO, input, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024,
    // deadline: a deep-show run that never answers is stopped so the test fails instead of hanging
    timeout: 1_800_000, killSignal: 'SIGKILL',
  });
  expect(r.error, `deep-show run starts and answers: ${String(r.error)}`).toBeUndefined();
  expect(r.status, `deep-show run exits 0: ${(r.stdout ?? '').slice(0, 600)} ${(r.stderr ?? '').slice(-600)}`).toBe(0);
  const out = JSON.parse((r.stdout ?? '').trim()) as JsonObject;
  expect(out['ok'], `deep-show run takes the scenario: ${shown(out)}`).toBe(true);
  const replies = Array.isArray(out['replies']) ? out['replies'] : [];
  expect(replies.length, 'deep-show run gives one reply per deep_kinds call').toBe(kinds.length);
  return new Map(kinds.map((kind, i) => {
    const reply = replies[i];
    if (!isObject(reply)) return [kind, `its reply is not an object: ${shown(reply)}`];
    if (reply['error'] !== undefined) return [kind, `deep_kinds refused it: ${shown(reply['error'])}`];
    const lines = reply['lines'];
    if (!Array.isArray(lines)) return [kind, `its reply holds no lines: ${shown(reply)}`];
    const bad = lines.find((l) => !isObject(l));
    return [kind, bad === undefined ? (lines as JsonObject[]) : `a line is not one field object: ${shown(bad)}`];
  }));
}

const detail = (v: Json | undefined): Json => v ?? null;

export function fieldMismatches(kind: string, dumped: DumpedField[], lines: JsonObject[]): string[] {
  const out: string[] = [];
  const byName = new Map(lines.map((l) => [String(l['name']), l]));
  const dumpedNames = new Set(dumped.map((f) => String(f['name'])));
  for (const field of dumped) {
    const name = String(field['name']);
    const line = byName.get(name);
    if (!line) {
      out.push(`${kind}.${name}: deep_kinds leaves out a field the core's dump gives`);
      continue;
    }
    for (const key of DETAILS) {
      if (!isDeepStrictEqual(detail(line[key]), detail(field[key]))) out.push(`${kind}.${name}: deep_kinds gives ${key} ${shown(line[key])}, the core's dump ${shown(field[key])}`);
    }
  }
  for (const name of byName.keys()) if (!dumpedNames.has(name)) out.push(`${kind}.${name}: deep_kinds gives a field the core's dump doesn't`);
  return out;
}
