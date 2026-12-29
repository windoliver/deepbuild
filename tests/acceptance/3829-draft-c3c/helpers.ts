import { spawnSync } from 'node:child_process';
import { accessSync, constants, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const SKILL = join(REPO, 'skills', 'deepbuild-canvas', 'SKILL.md');
export const MERGE_BASE_SKILL = join(HERE, 'merge-base-skill.md');
export const BUILD_MS = 7_200_000;
export const RUN_MS = 1_200_000;
const MIB = 1024 * 1024;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const brief = (v: unknown, n = 600): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const executable = (path: string): boolean => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } };

function fullDeepShow(): { path: string; error: string } {
  const supplied = process.env['DEEP_BIN_DIR'];
  if (supplied !== undefined) {
    const path = join(resolve(supplied), 'deep-show');
    return { path, error: executable(path) ? '' : 'DEEP_BIN_DIR holds no deep-show to run' };
  }
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  // deadline: a cold build of the full deep-show on a loaded machine takes up to two hours
  const r = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: BUILD_MS });
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  const path = join(target, 'debug', 'deep-show');
  if (r.error || r.status !== 0) return { path, error: `cargo build --locked --bin deep-show failed: ${r.error?.message ?? ''}${(r.stderr ?? '').slice(-3000)}` };
  return { path, error: executable(path) ? '' : `${path} was not built` };
}

function dumpKinds(show: string, dir: string): JsonValue | string {
  // deadline: dumping the whole sealed listing takes seconds; twenty minutes means it hangs
  const r = spawnSync(show, ['kinds', '--dump', dir], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: RUN_MS });
  if (r.error || r.status !== 0) return `deep-show kinds --dump exited ${String(r.status)}: ${r.error?.message ?? ''}${(r.stderr ?? '').slice(-2000)}`;
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  if (files.length !== 1) return `deep-show kinds --dump wrote ${files.length} dumps, not one`;
  return JSON.parse(readFileSync(join(dir, files[0]!), 'utf8')) as JsonValue;
}

function playCalls(show: string, evidence: string, calls: JsonObject[]): JsonObject[] | string {
  // deadline: one deep_kinds call per kind answers in seconds; twenty minutes means it hangs
  const r = spawnSync(show, ['run'], { cwd: REPO, input: `${JSON.stringify({ evidence, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * MIB, timeout: RUN_MS });
  if (r.error || r.status !== 0) return `deep-show run exited ${String(r.status)}: ${r.error?.message ?? ''}${(r.stderr ?? '').slice(-2000)}`;
  const lines = r.stdout.split('\n').filter((l) => l !== '');
  if (lines.length !== 1) return `deep-show run answered ${lines.length} lines to one scenario: ${r.stdout.slice(0, 600)}`;
  const out = JSON.parse(lines[0]!) as JsonValue;
  const replies: JsonValue[] = isObject(out) && out['ok'] === true && Array.isArray(out['replies']) ? out['replies'] : [];
  if (replies.length !== calls.length) return `deep-show run gave no reply per call: ${brief(out)}`;
  return replies.map((x) => (isObject(x) ? x : { reply: x }));
}

export function kindFieldsOfDump(dump: JsonValue): Map<string, JsonObject[]> {
  const registries: JsonValue[] = isObject(dump) && Array.isArray(dump['registries']) ? dump['registries'] : [];
  const kinds = registries.filter(isObject).find((r) => r['name'] === 'kind@1');
  const entries: JsonValue[] = kinds && Array.isArray(kinds['entries']) ? kinds['entries'] : [];
  const fieldsOf = (e: JsonObject): JsonObject[] => {
    const fields: JsonValue[] = Array.isArray(e['fields']) ? e['fields'] : [];
    return fields.filter(isObject);
  };
  return new Map(entries.filter(isObject).map((e): [string, JsonObject[]] => [String(e['name']), fieldsOf(e)]));
}

export function kindsSection(skill: string): string {
  const start = skill.search(/^## Kinds\b/m);
  if (start < 0) return '';
  const next = skill.slice(start + 1).search(/^## /m);
  return next < 0 ? skill.slice(start) : skill.slice(start, start + 1 + next);
}

export const namesIn = (text: string): string[] => [...new Set(text.match(/\b[a-z][a-z0-9_.]*[a-z0-9_]@\d+\b/g) ?? [])];

export function topLevelParts(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let from = 0;
  for (let at = 0; at < text.length; at++) {
    const c = text[at];
    if (quoted) {
      if (c === '\\') at++;
      else if (c === '"') quoted = false;
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (depth === 0 && c === ';' && text[at + 1] === ' ') {
      parts.push(text.slice(from, at));
      from = at + 2;
      at++;
    }
  }
  parts.push(text.slice(from));
  return parts;
}

export function fieldNamesByKind(skill: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const lines = kindsSection(skill).split('\n');
  const start = lines.findIndex((l) => /^### kind@1\s*$/.test(l));
  if (start < 0) return out;
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('### ')) break;
    const head = /^- ([a-z][a-z0-9_.]*@\d+)(?: \([^)]*\))?: /.exec(line);
    if (head) out.set(head[1]!, topLevelParts(line.slice(head[0].length)).map((part) => /^[^ :]+/.exec(part)?.[0] ?? part));
  }
  return out;
}

export interface KindReadings { listed: string[]; dumped: Map<string, JsonObject[]>; answers: Map<string, JsonObject> }

function readKinds(scratch: (tag: string) => string): KindReadings | string {
  const show = fullDeepShow();
  if (show.error) return show.error;
  const dump = dumpKinds(show.path, scratch('dump'));
  if (typeof dump === 'string') return dump;
  const dumped = kindFieldsOfDump(dump);
  const listed = namesIn(kindsSection(readFileSync(SKILL, 'utf8'))).filter((name) => dumped.has(name));
  const replies = playCalls(show.path, scratch('evidence'), listed.map((path) => ({ call: 'deep_kinds', op: 'field', path })));
  if (typeof replies === 'string') return replies;
  return { listed, dumped, answers: new Map(listed.map((kind, i): [string, JsonObject] => [kind, replies[i]!])) };
}

export function useKindReadings(): () => KindReadings {
  let readings: KindReadings | string = 'deep-show was not read';
  const made: string[] = [];
  const scratch = (tag: string): string => {
    const dir = mkdtempSync(join(tmpdir(), `deep-3829-c3c-${tag}-`));
    made.push(dir);
    return dir;
  };
  // deadline: the hook builds the full deep-show, which on a loaded machine takes up to two hours
  beforeAll(() => { readings = readKinds(scratch); }, BUILD_MS);
  afterAll(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(typeof readings === 'string' ? readings : '', 'the full deep-show built, dumped its kinds and answered each deep_kinds call').toBe('');
    return readings as KindReadings;
  };
}

export function linesOf(reply: JsonObject | undefined): JsonObject[] | string {
  if (reply === undefined) return 'no reply';
  if (isObject(reply['error'])) return `refused: ${brief(reply['error'], 400)}`;
  const lines = reply['lines'];
  if (!Array.isArray(lines) || !lines.every(isObject)) return `no field lines: ${brief(reply, 400)}`;
  return lines as JsonObject[];
}

const canonical = (v: JsonValue | undefined): string => {
  if (v === undefined || v === null) return 'null';
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (isObject(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
};
const DETAILS = ['name', 'type', 'unit', 'range', 'default'] as const;
const detailsOf = (field: JsonObject): string => canonical(Object.fromEntries(DETAILS.map((k) => [k, field[k] ?? null])) as JsonObject);

export function detailGaps(kind: string, dumped: JsonObject[], lines: JsonObject[] | string): string[] {
  if (typeof lines === 'string') return [`${kind}: deep_kinds gave no fields: ${lines}`];
  const want = dumped.map(detailsOf).sort();
  const got = lines.map(detailsOf).sort();
  if (want.join('\n') === got.join('\n')) return [];
  const missing = want.filter((w) => !got.includes(w));
  const extra = got.filter((g) => !want.includes(g));
  return [`${kind}: deep_kinds gives ${got.length} fields where the dump gives ${want.length}; the dump's, not in deep_kinds: ${missing.join(' ')}; deep_kinds', not in the dump: ${extra.join(' ')}`];
}

export function missingBaseFields(kind: string, base: string[], lines: JsonObject[] | string): string[] {
  if (typeof lines === 'string') return [`${kind}: deep_kinds gave no fields: ${lines}`];
  const names = new Set(lines.map((l) => l['name']));
  const missing = base.filter((name) => !names.has(name));
  return missing.length ? [`${kind}: deep_kinds leaves out ${missing.join(', ')}, which the merge base's skill lists`] : [];
}
