import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { countTokens } from 'gpt-tokenizer/encoding/o200k_base';
import { afterAll, beforeAll, expect } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = realpathSync(join(HERE, '..', '..', '..'));
export const CANVAS = 'skills/deepbuild-canvas/SKILL.md';
export const GENERATOR = 'scripts/canvas-skill.mjs';
export const BASE_CANVAS = join(HERE, 'fixtures/base-canvas-SKILL.md');
export const BASE = '08d10ec350d6df5e3864ff9915884146307012ab';
export const CEILING = 10_000;
export const STAMP_BYTES = 64;
export const STAMP_TOKENS = 32;
export const PLANT_KIND = 'camera@1';
export const PLANT_FIELD = 'fov';
export const PLANTED_NAME = 'planted.kind@1';
export const TIMEOUT = 3_600_000;

export interface Field { name: string; type?: string; unit?: string | null; range?: (number | null)[] | null; list?: boolean; default?: unknown; forms?: string[] }
export interface Entry { name: string; description?: string; fields: Field[] }
export interface Registry { name: string; entries: Entry[] }
export interface Dump { format: string; registries: Registry[] }
export type Reply = Record<string, unknown>;

export function blocked(why: string): never { throw Error(`BLOCKED: ${why}`); }
export const read = (rel: string): string => readFileSync(join(REPO, rel), 'utf8');
export const baseSkill = (): string => readFileSync(BASE_CANVAS, 'utf8');
export const bytes = (text: string): number => Buffer.byteLength(text, 'utf8');
export const tokens = (text: string): number => countTokens(text);
const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} must fail, but nothing was found wrong`).toBeGreaterThan(0);
  expect(failures.some((f) => names.every((n) => f.includes(n))), `${what}: one failure names ${names.join(' and ')}; the failures were:\n  ${failures.join('\n  ')}`).toBe(true);
}

const CARGO_ENV = { CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full', '--message-format=json-render-diagnostics'];

function buildShow(): { bin: string; error: string } {
  const r = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, ...CARGO_ENV } });
  if (r.error) return { bin: '', error: `BLOCKED: cargo could not run: ${r.error.message}` };
  if (r.status !== 0) return { bin: '', error: `BLOCKED: cargo ${CARGO_ARGS.join(' ')} exits ${r.status}: ${(r.stderr ?? '').slice(-4000)}` };
  let bin = '';
  for (const line of (r.stdout ?? '').split('\n')) {
    type Message = { reason?: string; target?: { name?: string }; executable?: string } | null;
    let m: Message;
    try { m = JSON.parse(line) as Message; } catch { continue; }
    if (m?.reason === 'compiler-artifact' && m.target?.name === 'deep-show' && typeof m.executable === 'string') bin = m.executable;
  }
  if (!bin || !existsSync(bin)) return { bin: '', error: 'BLOCKED: cargo built deep-show but named no executable for it' };
  return { bin, error: '' };
}

const made: string[] = [];
export function tempDir(tag: string): string {
  const d = realpathSync(mkdtempSync(join(tmpdir(), `deep-3829-${tag}-`)));
  made.push(d);
  return d;
}

export function useShow(): () => string {
  let built = { bin: '', error: 'BLOCKED: deep-show was not built' };
  beforeAll(() => { built = buildShow(); }, 7_200_000); // deadline: a cold deep-show build on a loaded machine; two hours turn a hung cargo into a failure.
  afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => {
    expect(built.error, 'deep-show builds').toBe('');
    return built.bin;
  };
}

export function run(bin: string, scenario: Record<string, unknown>): Reply[] {
  const calls = Array.isArray(scenario['calls']) ? (scenario['calls'] as unknown[]) : [];
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' }); // deadline: one deep-show run of a few hundred deep_kinds calls; half an hour turns a hang into a failure.
  if (r.error) throw Error(`INCONCLUSIVE: deep-show run did not finish: ${r.error.message}`);
  expect(r.status, `deep-show run exits 0; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-show run writes one line').toBe(1);
  const out = JSON.parse(lines[0]!) as { ok?: boolean; replies?: unknown[] };
  expect(out.ok === true && Array.isArray(out.replies) && out.replies.length === calls.length, `deep-show run takes the scenario: ${lines[0]!.slice(0, 1500)}`).toBe(true);
  return (out.replies ?? []).map((x) => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Reply) : { reply: x }));
}

export function kindsDump(bin: string): Dump {
  const dir = tempDir('dump');
  const r = spawnSync(bin, ['kinds', '--dump', dir], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) blocked(`deep-show kinds --dump exits ${r.status}: ${(r.stderr ?? '').slice(-800)}`);
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  if (files.length !== 1) blocked(`deep-show kinds --dump wrote ${files.length} dumps, not one`);
  const dump = JSON.parse(readFileSync(join(dir, files[0]!), 'utf8')) as Dump;
  if (dump.format !== 'kinds.dump@1' || !Array.isArray(dump.registries)) blocked(`deep-show kinds --dump wrote ${String(dump.format)}, not a kinds.dump@1 dump`);
  const shaped = dump.registries.flatMap((reg) => reg.entries).filter((e) => e.fields.some((f) => f.type === 'json'));
  const replies = shaped.length ? run(bin, { evidence: dir, calls: shaped.map((e) => ({ call: 'deep_kinds', op: 'field', path: e.name })) }) : [];
  shaped.forEach((e, i) => {
    const lines = (replies[i]?.['lines'] ?? []) as Field[];
    for (const f of e.fields) {
      const forms = lines.find((l) => l.name === f.name)?.forms;
      if (f.type === 'json' && Array.isArray(forms) && forms.length) f.forms = forms;
    }
  });
  return dump;
}

export const kindRegistry = (dump: Dump): Entry[] => dump.registries.find((reg) => reg.name === 'kind@1')?.entries ?? [];
export const dumpKinds = (dump: Dump): string[] => kindRegistry(dump).map((e) => e.name).filter((n) => !n.startsWith('test.'));
export const dumpNames = (dump: Dump): Set<string> => new Set(dump.registries.flatMap((reg) => reg.entries.map((e) => e.name)));
export function withoutKind(dump: Dump, name: string): Dump {
  const out = clone(dump);
  for (const reg of out.registries) reg.entries = reg.entries.filter((e) => e.name !== name);
  return out;
}

type Generator = { canvasSkill: (dump: Dump) => string; drift: (dump: Dump, onDisk: string | null) => string[] };
export async function generator(): Promise<Generator> {
  const mod = (await import(pathToFileURL(join(REPO, GENERATOR)).href)) as Record<string, unknown>;
  if (typeof mod['canvasSkill'] !== 'function') blocked(`${GENERATOR} exports no canvasSkill(dump)`);
  if (typeof mod['drift'] !== 'function') blocked(`${GENERATOR} exports no drift(dump, onDisk), its check`);
  return mod as unknown as Generator;
}

export function checkCli(): { status: number | null; stderr: string } {
  const r = spawnSync(process.execPath, [join(REPO, GENERATOR), '--check'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...CARGO_ENV }, timeout: 3_000_000, killSignal: 'SIGKILL' }); // deadline: the check builds deep-show before it dumps; fifty minutes turn a hang into a failure.
  if (r.error) throw Error(`INCONCLUSIVE: ${GENERATOR} --check did not finish: ${r.error.message}`);
  return { status: r.status, stderr: (r.stderr ?? '').trim() };
}

export function kindsSection(text: string): string {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => /^## Kinds\b/.test(l));
  if (start < 0) return '';
  const next = lines.findIndex((l, i) => i > start && /^## /.test(l));
  const section = lines.slice(start, next < 0 ? undefined : next).join('\n');
  return next < 0 ? section : `${section}\n`;
}

const KIND = '[a-z][a-z0-9_.]*[a-z0-9_]@\\d+';
const LEAD = new RegExp(`^(${KIND}(?:\\s*\\([^)]*\\))?(?:\\s*,\\s*${KIND}(?:\\s*\\([^)]*\\))?)*)`);
export interface IndexLine { line: string; names: string[]; lead: string }
export function indexLines(text: string): IndexLine[] {
  return kindsSection(text).split('\n').filter((l) => l.trim() !== '' && !/^\s*#/.test(l)).map((line) => {
    const bare = line.replace(/^\s*(?:[-*+]|\d+\.|\|)\s*/, '').replace(/[`*]/g, '').trimStart();
    const m = LEAD.exec(bare);
    const names = m ? [...m[1]!.replace(/\([^)]*\)/g, '').matchAll(new RegExp(KIND, 'g'))].map((x) => x[0]) : [];
    return { line, names, lead: /^[a-z][\w.@-]*/.exec(bare)?.[0] ?? '' };
  });
}
export function listedKinds(text: string, dump: Dump): string[] {
  const kinds = new Set(kindRegistry(dump).map((e) => e.name));
  return [...new Set(indexLines(text).flatMap((l) => l.names).filter((n) => kinds.has(n) || n.startsWith('test.')))];
}

export function sizeOf(skill: string): { skillBytes: number; sectionBytes: number; skillTokens: number; sectionTokens: number } {
  const section = kindsSection(skill);
  return { skillBytes: bytes(skill), sectionBytes: bytes(section), skillTokens: tokens(skill), sectionTokens: tokens(section) };
}
export function sizeFailures(skill: string, what: string): string[] {
  const now = sizeOf(skill);
  const was = sizeOf(baseSkill());
  const out: string[] = [];
  if (now.sectionBytes === 0) out.push(`${what} has no Kinds section`);
  if (now.sectionBytes > CEILING) out.push(`${what}'s Kinds section is ${now.sectionBytes} bytes, over ${CEILING}`);
  const sectionFall = was.sectionBytes - now.sectionBytes;
  const skillFall = was.skillBytes - now.skillBytes;
  if (skillFall < sectionFall - STAMP_BYTES) out.push(`${what} is ${now.skillBytes} bytes against the merge base's ${was.skillBytes}: it falls ${skillFall} bytes where its Kinds section falls ${sectionFall} (${was.sectionBytes} to ${now.sectionBytes})`);
  const tokenSectionFall = was.sectionTokens - now.sectionTokens;
  const tokenSkillFall = was.skillTokens - now.skillTokens;
  if (tokenSkillFall < tokenSectionFall - STAMP_TOKENS) out.push(`${what} is ${now.skillTokens} tokens by o200k_base against the merge base's ${was.skillTokens}: it falls ${tokenSkillFall} where its Kinds section falls ${tokenSectionFall} (${was.sectionTokens} to ${now.sectionTokens})`);
  return out;
}

export function entryFailures(text: string, dump: Dump, what: string): string[] {
  const out: string[] = [];
  const lines = indexLines(text);
  for (const l of lines) {
    for (const n of l.names) if (n.startsWith('test.')) out.push(`${what} lists ${n}, a name that begins test.`);
    if (l.lead.startsWith('test.') && !l.names.includes(l.lead)) out.push(`${what} lists ${l.lead}, a name that begins test.`);
  }
  const listed = listedKinds(text, dump);
  if (!listed.length) out.push(`${what} lists no kind of the dump's kind@1 registry`);
  const described = new Map(kindRegistry(dump).map((e) => [e.name, e.description]));
  for (const name of listed) {
    const line = lines.find((l) => l.names.includes(name))!.line;
    const written = described.get(name);
    if (typeof written !== 'string' || collapse(written) === '') out.push(`${what} lists ${name}, which has no written line in the core's dump`);
    else if (/^a kind \(/.test(written)) out.push(`${what} lists ${name}, whose line in the core's dump is generated, not written: ${written}`);
    else if (!collapse(line).includes(collapse(written))) out.push(`${what} lists ${name} without its written line "${written}": ${line.slice(0, 300)}`);
  }
  return out;
}

export function baseKindFields(): Map<string, string | null> {
  const lines = baseSkill().split('\n');
  const start = lines.indexOf('### kind@1');
  if (start < 0) blocked('the merge base\'s canvas skill fixture holds no "### kind@1" section');
  const out = new Map<string, string | null>();
  for (const line of lines.slice(start + 1)) {
    if (/^###? /.test(line)) break;
    const withFields = new RegExp(`^- (${KIND})(?: \\([^)]*\\))?: (.*)$`).exec(line);
    if (withFields) { out.set(withFields[1]!, withFields[2]!); continue; }
    if (line.startsWith('- ')) for (const m of line.slice(2).replace(/\([^)]*\)/g, '').matchAll(new RegExp(KIND, 'g'))) out.set(m[0], null);
  }
  if (out.size < 50) blocked(`the merge base's canvas skill fixture lists ${out.size} kinds under kind@1, fewer than it holds`);
  return out;
}

export function renderField(f: Field): string {
  const type = f.type === 'json' ? (f.forms ?? []).join(' | ') : f.list ? `[${f.type}]` : f.type;
  const what = [type, f.unit ?? '', Array.isArray(f.range) ? `[${f.range.map((n) => (n === null ? '…' : n)).join(', ')}]` : ''].filter(Boolean).join(' ');
  return `${f.name}${what ? `: ${what}` : ''}${f.default !== undefined && f.default !== null ? ` = ${JSON.stringify(f.default)}` : ''}`;
}

export const fieldCalls = (names: readonly string[]): Record<string, unknown>[] => names.map((name) => ({ call: 'deep_kinds', op: 'field', path: name }));
export function fieldReplies(bin: string, names: readonly string[]): Map<string, Reply> {
  const replies = run(bin, { evidence: tempDir('ev'), calls: fieldCalls(names) });
  return new Map(names.map((n, i) => [n, replies[i]!]));
}

export function fieldFailures(listed: readonly string[], replies: Map<string, Reply>, base: Map<string, string | null>): string[] {
  const out: string[] = [];
  if (!listed.length) out.push('no listed kind to call deep_kinds for');
  for (const kind of listed) {
    const reply = replies.get(kind);
    const lines = reply?.['lines'];
    if (!reply || reply['error'] !== undefined || !Array.isArray(lines)) { out.push(`${kind}: one deep_kinds field call returns no field lines: ${JSON.stringify(reply).slice(0, 400)}`); continue; }
    if (reply['next'] !== undefined || reply['truncated'] === true || reply['cursor'] !== undefined) { out.push(`${kind}: one deep_kinds call returns its fields only in part: ${JSON.stringify(reply).slice(0, 400)}`); continue; }
    if (!base.has(kind)) continue;
    const listedThen = base.get(kind) ?? null;
    const rendered = (lines as Field[]).map(renderField);
    if (listedThen === null) {
      if (rendered.length) out.push(`${kind}: deep_kinds gives ${rendered.length} fields (${rendered.join('; ').slice(0, 300)}), where the merge base's skill lists none`);
      continue;
    }
    const joined = rendered.join('; ');
    if (joined === listedThen) continue;
    const padded = `; ${listedThen}; `;
    const lengthOk = rendered.reduce((n, r) => n + r.length, 0) + 2 * Math.max(0, rendered.length - 1) === listedThen.length;
    const missing = rendered.filter((r) => !padded.includes(`; ${r}; `));
    for (const r of missing) {
      const name = r.split(/[:= ]/)[0]!;
      const then = listedThen.split('; ').find((s) => s === name || s.startsWith(`${name}:`) || s.startsWith(`${name} =`));
      out.push(`${kind}.${name}: deep_kinds gives "${r}", where the merge base's skill lists ${then === undefined ? 'no such field' : `"${then}"`}`);
    }
    if (!missing.length && !lengthOk) out.push(`${kind}: deep_kinds gives the fields "${joined.slice(0, 600)}", where the merge base's skill lists "${listedThen.slice(0, 600)}"`);
  }
  return out;
}

export function withoutRange(replies: Map<string, Reply>, kind: string, field: string): Map<string, Reply> {
  const out = new Map([...replies].map(([k, v]) => [k, clone(v)]));
  const lines = out.get(kind)?.['lines'];
  const f = Array.isArray(lines) ? (lines as Field[]).find((l) => l.name === field) : undefined;
  if (!f || !Array.isArray(f.range)) blocked(`deep_kinds gives no range for ${kind}.${field} to leave out`);
  delete f.range;
  return out;
}

export function coverageFailures(text: string, dump: Dump, what: string): string[] {
  const out: string[] = [];
  const indexed = new Set(indexLines(text).flatMap((l) => l.names));
  for (const k of dumpKinds(dump)) if (!indexed.has(k)) out.push(`${what}'s index lacks ${k}, which the core's dump holds`);
  const known = dumpNames(dump);
  for (const n of indexed) if (!known.has(n)) out.push(`${what}'s index lists ${n}, which the core's dump lacks`);
  return out;
}

export function indexEntryLine(text: string, name: string): string {
  const own = indexLines(text).filter((l) => l.names.length === 1 && l.names[0] === name);
  if (own.length !== 1) blocked(`the index has ${own.length} lines of its own for ${name}, not one`);
  return own[0]!.line;
}
export function withoutEntry(text: string, name: string): string {
  const line = indexEntryLine(text, name);
  const at = text.indexOf(`\n${line}\n`);
  if (at < 0) blocked(`the line for ${name} is not a whole line of the skill`);
  return `${text.slice(0, at)}${text.slice(at + line.length + 1)}`;
}
export function withPlantedEntry(text: string, like: string, planted: string): string {
  const line = indexEntryLine(text, like);
  const copy = line.split(like).join(planted);
  return text.replace(`\n${line}\n`, () => `\n${line}\n${copy}\n`);
}
