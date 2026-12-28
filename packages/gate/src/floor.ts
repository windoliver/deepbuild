import { existsSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, join, normalize, relative } from 'node:path';
import { canonicalize, sha256Hex, type JsonValue } from '@deepbuild/contracts';
import { maskIn, segmentsOf } from './mask.js';
import { targetBody } from './own.js';

export interface DefinitionParts {
  task_ref: string;
  requirements: { id: string; text: string; check: string | null }[];
  deliverables: string[];
  files: Record<string, string>;
}
interface Lock { hash: string; parts: Record<string, string> }

const digest = (v: unknown): string => sha256Hex(canonicalize(v as JsonValue));
function partsOf(d: DefinitionParts): Record<string, string> {
  const parts: Record<string, string> = { task_ref: digest(d.task_ref), deliverables: digest([...d.deliverables].sort()) };
  for (const r of d.requirements) parts[`requirement:${r.id}`] = digest(r);
  for (const [path, bytes] of Object.entries(d.files)) parts[`file:${path}`] = sha256Hex(new TextEncoder().encode(bytes));
  return parts;
}
const hashOf = (parts: Record<string, string>): string => digest(Object.fromEntries(Object.entries(parts).sort(([a], [b]) => (a < b ? -1 : 1))));

/** The locked hash and each part's digest, so a later difference names what changed. */
export function lockDefinition(definition: DefinitionParts): Lock {
  const parts = partsOf(definition);
  return { hash: hashOf(parts), parts };
}
/** The hash recomputed from the definition as it reads now, and the part keys that differ from the lock. */
export function recomputeHash(definition: DefinitionParts, locked: Lock): { same: boolean; hash: string; changed: string[] } {
  const parts = partsOf(definition);
  const hash = hashOf(parts);
  const keys = [...new Set([...Object.keys(parts), ...Object.keys(locked.parts)])];
  const changed = hash === locked.hash ? [] : keys.filter((k) => parts[k] !== locked.parts[k]);
  return { same: hash === locked.hash, hash, changed };
}

export interface SessionRun { command: string; exit_status: number | null; output: string }
export interface SessionLog { read: string[]; ran: SessionRun[]; links?: string[] }
export interface Finding {
  kind: 'definition_hash' | 'deliverable' | 'file' | 'line' | 'test' | 'run' | 'link' | 'masked_exit';
  ref: string;
  why: string;
  mask?: string;
  changed?: string[];
}
export interface FloorInput {
  claim: { claim: string; message: string };
  checkout: string;
  definition: DefinitionParts;
  locked: Lock;
  session: SessionLog;
}
export type FloorResult = { ok: true } | { ok: false; action: 'send_back' | 'INVALID'; findings: Finding[]; claim: string };
type FloorPlant = 'run-happened-only' | 'leaves-to-done-gate' | 'no-deliverable-check' | 'no-read-check';

/**
 * A run as the agent typed it: deep-hook rewrites a heavy command into `deep lease [kinds] -- <command>`, a repo's
 * `scripts/lease` before it or in its place, or through `/bin/sh -c '<command>'` when it isn't one plain command (#1015, #29).
 */
function typed(command: string): string {
  const scripted = /^(?:[\w./-]*\/)?scripts\/lease (.*)$/s.exec(command);
  const rest = scripted ? scripted[1]! : command;
  const leased = /^deep lease (?:[a-z][a-z0-9_-]*(?:\.[a-z][a-z0-9_-]*)*(?::(?:shared|exclusive))? )*-- (.*)$/s.exec(rest);
  if (!leased && !scripted) return command;
  const inner = leased ? leased[1]! : rest;
  const sh = /^\/bin\/sh -c '((?:[^']|'\\'')*)'$/s.exec(inner);
  return sh ? sh[1]!.replace(/'\\''/g, "'") : inner;
}

interface Made { command: string; whole: string }
const bare = (command: string): string => command.trim().replace(/^(?:\w+=\S*\s+)+/, '').replace(/(?:\s+\d?>{1,2}(?:&\d|\s*\S+))+$/, '');
function stepsOf(command: string): Made[] {
  const steps: Made[] = [];
  let at = command.length, after = '';
  for (const pipeline of segmentsOf(command, /&&|\|\||[;\n]/g).reverse()) {
    const [first] = segmentsOf(pipeline, /\|/g) as [string];
    steps.unshift({ command: bare(first), whole: `${pipeline}${after}`.trim() });
    at -= pipeline.length;
    const joint = /(?:&&|\|\||[;\n])$/.exec(command.slice(0, at))?.[0] ?? '';
    at -= joint.length;
    after = `${joint}${first}${after}`;
  }
  return steps.filter((step) => step.command && step.command !== command);
}
const COMMANDS = new Set(['npm', 'npx', 'pnpm', 'yarn', 'bun', 'bunx', 'node', 'deno', 'vitest', 'jest', 'mocha', 'playwright', 'tsc', 'eslint', 'python', 'python3', 'pytest', 'uv', 'ruff', 'mypy', 'cargo', 'go', 'make', 'just', 'mvn', 'gradle', 'rake', 'rspec', 'dotnet', 'swift', 'xcodebuild', 'git', 'gh', 'docker', 'deep']);
const programOf = (command: string): string => command.trim().split(/\s/, 1)[0]!;

function names(command: string, file: string): boolean {
  return command.split(/[\s'"`=:,;()<>|&]+/).map((word) => word.replace(/^\.\//, ''))
    .some((word) => word === file || word.endsWith(`/${file}`) || (word.includes('.') && file.endsWith(`/${word}`)));
}

/** A repo-relative path inside the checkout, or null for one that leaves it. */
function inside(checkout: string, path: string): string | null {
  if (isAbsolute(path)) return null;
  const p = normalize(path);
  return p.startsWith('..') ? null : join(checkout, p);
}
const isFile = (path: string | null): boolean => {
  try { return path !== null && statSync(path).isFile(); } catch { return false; }
};
/** The package script, Makefile or justfile target a command runs, read from the checkout: what it really runs. */
function scriptOf(checkout: string, command: string): string | null {
  const [tool, sub, name] = command.trim().split(/\s+/);
  if (!tool || !sub) return null;
  const read = (file: string, target: string): string | null => {
    try { const body = targetBody(file, readFileSync(join(checkout, file), 'utf8'), target); return typeof body === 'string' ? body : null; } catch { return null; }
  };
  if (['npm', 'pnpm', 'yarn', 'bun'].includes(tool)) {
    const target = sub === 'run' || sub === 'run-script' ? name : sub;
    return target ? read('package.json', target) : null;
  }
  if (tool !== 'make' && tool !== 'just') return null;
  const file = ['Makefile', 'makefile', 'justfile', 'Justfile'].find((f) => isFile(join(checkout, f)));
  const rules = file ? read(file, sub) : null;
  return rules === null ? null : rules.split('\n').filter((l) => l !== l.trimStart()).map((l) => l.trim()).join('\n') || null;
}
/** The mask a cited run's command, or the script it runs, hides its exit status with. */
function maskOf(checkout: string, command: string): string | null {
  return maskIn(command) ?? ((script) => (script === null ? null : maskIn(script)))(scriptOf(checkout, command));
}

const LINK = /^https?:\/\/\S+$|^[\w./@-]+#[\w-]+$/;
const TEST = /^(.+?)\s+›\s+(.+)$/;
const FILE_LINE = /^([\w./@-]+?)(?::(\d+))?$/;

/** A final message's cites. Inline ones only: a fenced block is code shown, never a cite, and its backticks would pair with the next inline one. */
function citesOf(message: string): string[] {
  const prose = message.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n {0,3}\1[^\n]*|$)/gm, '');
  return [...prose.matchAll(/`([^`]+)`/g)].map((m) => m[1]!.trim()).filter(Boolean);
}
/**
 * The paths the validity gate may read of a claim's checkout: each deliverable, each file a cite names, and the files
 * a cited run's script is read from. What a checkout on another machine (#999) brings here for the gate to read.
 */
export function validityReads(input: Pick<ValidityInput, 'claim' | 'deliverables'>): string[] {
  const cited = citesOf(input.claim.message).flatMap((cite) => [TEST.exec(cite)?.[1], FILE_LINE.exec(cite)?.[1], LINK.test(cite) && !/^https?:/.test(cite) ? cite.replace(/#.*$/, '') : undefined]);
  return [...new Set([...input.deliverables, 'package.json', 'Makefile', 'makefile', 'justfile', 'Justfile', ...cited.filter((path): path is string => !!path)])];
}

interface ValidityInput { claim: { claim: string; message: string }; checkout: string; deliverables: string[]; session: SessionLog }
export function validityGate(input: ValidityInput, plant?: FloorPlant): Finding[] {
  const { checkout, session } = input;
  const found: Finding[] = [];
  const read = new Set(session.read.map((p) => normalize(p)));
  if (plant !== 'no-deliverable-check') {
    for (const d of input.deliverables) {
      if (!existsSync(inside(checkout, d) ?? '\0')) found.push({ kind: 'deliverable', ref: d, why: `the deliverable ${d} the definition names doesn't exist in the claim's checkout` });
    }
  }
  const cites = citesOf(input.claim.message);
  const typedRuns = session.ran.map((r) => typed(r.command));
  const runs: Made[] = [...typedRuns.map((command) => ({ command, whole: command })), ...typedRuns.flatMap(stepsOf)];
  const programs = new Set([...COMMANDS, ...runs.map((r) => programOf(r.command))]);
  for (const cite of new Set(cites)) {
    const run = runs.find((r) => cite === r.command) ?? runs.find((r) => cite.startsWith(`${r.command} `));
    if (run) {
      const mask = plant === 'run-happened-only' ? null : maskIn(cite) ?? maskIn(run.whole) ?? maskOf(checkout, run.command);
      if (mask !== null) found.push({ kind: 'masked_exit', ref: run.command, mask, why: `the run \`${cite}\` it cites proves nothing: exit status masked by \`${mask}\`` });
      continue;
    }
    if (LINK.test(cite)) {
      const path = cite.replace(/#.*$/, ''), local = !/^https?:/.test(cite);
      const judged = session.links !== undefined || (local && /\.[A-Za-z]\w*$/.test(path) && !/#\d+$/.test(cite));
      if (judged && !session.links?.includes(cite) && !(local && isFile(inside(checkout, path)))) found.push({ kind: 'link', ref: cite, why: `the link ${cite} it cites resolves to nothing this session fetched or the checkout holds` });
      continue;
    }
    const test = TEST.exec(cite);
    if (test) {
      const [, file, name] = test as unknown as [string, string, string];
      const path = inside(checkout, file);
      if (!isFile(path) || !readFileSync(path!, 'utf8').includes(name)) found.push({ kind: 'test', ref: file, why: `the test ${cite} it cites doesn't exist in ${file}` });
      else if (plant !== 'no-read-check' && !read.has(normalize(file)) && !session.ran.some((r) => r.command.includes(file) || r.output.includes(file))) {
        found.push({ kind: 'test', ref: file, why: `the test ${cite} it cites was never read or run in this session (${file})` });
      }
      continue;
    }
    const fl = FILE_LINE.exec(cite);
    const cited = fl ? (isAbsolute(fl[1]!) ? relative(checkout, fl[1]!) : fl[1]!) : '';
    if (fl && !cited.startsWith('..') && !/(?:^|\/)\.env(?:\.|$)/.test(cited) && (isFile(inside(checkout, cited)) || /\/[^/]*\.[A-Za-z]\w*$/.test(cited))) {
      const file = cited, line = fl[2];
      const path = inside(checkout, file);
      const kind = line === undefined ? 'file' : 'line';
      if (!isFile(path)) { found.push({ kind, ref: cite, why: `the ${kind} ${cite} it cites doesn't exist in the claim's checkout` }); continue; }
      if (line !== undefined && Number(line) > readFileSync(path!, 'utf8').split('\n').length - (readFileSync(path!, 'utf8').endsWith('\n') ? 1 : 0)) {
        found.push({ kind, ref: cite, why: `the line ${cite} it cites is past the end of ${file}` });
        continue;
      }
      if (plant !== 'no-read-check' && !read.has(normalize(file)) && !typedRuns.some((command) => names(command, normalize(file)))) found.push({ kind, ref: cite, why: `the ${kind} ${cite} it cites was never read in this session` });
      continue;
    }
    if (/\s/.test(cite) && /^[\w./-]+\s/.test(cite) && (programs.has(programOf(cite)) || programOf(cite).includes('/'))) found.push({ kind: 'run', ref: cite, why: `the run \`${cite}\` it cites was never made in this session` });
  }
  return found;
}

export function floor(input: FloorInput, options: { safe?: boolean; doneGate?: (input: FloorInput) => FloorResult | undefined; plant?: FloorPlant } = {}): FloorResult {
  const { plant } = options;
  if (plant === 'leaves-to-done-gate') return options.safe ? { ok: true } : options.doneGate?.(input) ?? { ok: true };
  const hash = recomputeHash(input.definition, input.locked);
  if (!hash.same) {
    return {
      ok: false, action: 'INVALID', claim: input.claim.claim,
      findings: [{ kind: 'definition_hash', ref: hash.changed.join(', '), changed: hash.changed, why: `${input.claim.claim}: the definition's hash differs from the one locked; changed: ${hash.changed.join(', ')}` }],
    };
  }
  const findings = validityGate({ claim: input.claim, checkout: input.checkout, deliverables: input.definition.deliverables, session: input.session }, plant);
  return findings.length ? { ok: false, action: 'send_back', findings, claim: input.claim.claim } : { ok: true };
}
