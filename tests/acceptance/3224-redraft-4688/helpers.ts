import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
export const BENCHMARK = pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href;

export const ITEMS = 10_000;
export const DOOR = 'r05050';

const SHOW = 'deep-show';
const SESSION = 'alpha';
const ulid = (prefix: string): string => `${prefix}${'1'.padStart(26 - prefix.length, '0')}`;
export const DOC = ulid('01JT3224D');
export const CLAIM = `claim:${ulid('01JT3224C')}`;
export const REQ = `req:${ulid('01JT3224Q')}`;

export interface Load { start: number; end: number }
export interface IdleMark { at: number; ticks: unknown }
export interface Verdict { status: string; reason?: string }
export interface Reference { name: string; model: string; chip: string; memoryBytes: number; cores: number }
export type Machine = Record<string, unknown>;
export interface Benchmark {
  references: readonly Reference[];
  fingerprint(): Machine;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
}

export const isObject = (value: JsonValue | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const brief = (value: unknown, cap = 1500): string => {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > cap ? `${text.slice(0, cap)}…` : text;
};

export function unfitness(machine: Machine, references: readonly Reference[]): string[] {
  const off: string[] = [];
  const hardware = references.some((r) => machine['model'] === r.model && machine['chip'] === r.chip && machine['memoryBytes'] === r.memoryBytes);
  if (!hardware) off.push(`${String(machine['model'])} ${String(machine['chip'])} ${String(machine['memoryBytes'])} bytes is none of ${references.map((r) => r.name).join(', ')}`);
  if (machine['power'] !== 'ac') off.push(`power is ${String(machine['power'])}, not mains`);
  if (machine['lowPowerMode'] !== false) off.push(`Low Power Mode is ${String(machine['lowPowerMode'])}`);
  if (machine['thermalState'] !== 'nominal') off.push(`thermal state is ${String(machine['thermalState'])}`);
  if (!machine['macosBuild']) off.push('the macOS build is missing');
  return off;
}

export function board(doorHeight: number): JsonObject {
  const items: JsonObject = {};
  for (let i = 0; i < ITEMS; i++) {
    const id = `r${String(i).padStart(5, '0')}`;
    items[id] = {
      id, kind: 'rect@1', name: id, order: `b${String(i).padStart(5, '0')}`,
      params: { box: [0, 0, 8, id === DOOR ? doorHeight : 6], paint: { fill: { role: 'muted' } } },
      at: { pos: [(i % 100) * 12, Math.floor(i / 100) * 8, 0] },
    };
  }
  return { format: 1, profile: 'board', title: 'Ten thousand rects', description: 'A board of 10,000 rects, 100 to a row, one of them the door.', size: [1280, 800], items };
}

export const show = (document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc: DOC, document, include: ['issues'] });
export const revisions = (): JsonObject => ({ call: 'revisions', doc: DOC });
export const verdict = (): JsonObject => ({ call: 'verdict', claim: CLAIM });

export function claims(since: string): JsonObject {
  const check: JsonObject = { kind: 'document.changes', since, within: [DOOR], created: 'refuse' };
  return { [CLAIM]: { session: SESSION, deliverables: [DOC], requirements: [{ id: REQ, check }] } };
}

function scenario(evidence: string, claimed: JsonObject, calls: JsonObject[]): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: `thread-${SESSION}`, name: SESSION, process: { pid: 4100, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }],
    panels: { main: { rect: [0, 0, 1280, 800] } },
    docs: { [DOC]: { panel: 'main' } },
    claims: claimed,
    calls,
  };
}

export function run(bin: string, claimed: JsonObject, calls: JsonObject[]): JsonObject[] {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-3224-redraft-'));
  try {
    const input = `${JSON.stringify(scenario(evidence, claimed, calls))}\n`;
    const r = spawnSync(bin, ['run'], {
      cwd: REPO, input, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024,
      // deadline: deep-show run ends once it has answered every call; this only turns a hang into a failure
      timeout: 600_000,
      killSignal: 'SIGKILL',
    });
    expect(r.error?.message ?? '', `${SHOW} run starts and ends within its bound`).toBe('');
    expect(r.status, `${SHOW} run exits 0; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
    const lines = (r.stdout ?? '').split('\n').filter((line) => line !== '');
    expect(lines.length, `${SHOW} run prints one answer`).toBe(1);
    const answer = JSON.parse(lines[0]!) as JsonValue;
    const replies = isObject(answer) ? answer['replies'] : undefined;
    expect(Array.isArray(replies) && replies.length === calls.length && replies.every((x) => isObject(x)), `${SHOW} run gives one reply per call: ${brief(answer)}`).toBe(true);
    return replies as JsonObject[];
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export function presented(reply: JsonObject | undefined, what: string): void {
  expect(reply?.['outcome'], `${what} is presented: ${brief(reply)}`).toBe('presented');
}

export function sinceHash(listed: JsonObject | undefined): string {
  const rows = listed?.['revisions'];
  const current = Array.isArray(rows) ? rows.find((row) => isObject(row) && row['state'] === 'current') : undefined;
  const hash = isObject(current) ? current['hash'] : undefined;
  expect(typeof hash === 'string' && hash !== '', `the revisions call lists a current revision with a hash: ${brief(listed)}`).toBe(true);
  return hash as string;
}

export function checkMs(reply: JsonObject | undefined): number {
  const rows = reply?.['requirements'];
  const row = Array.isArray(rows) ? rows.find((r) => isObject(r) && r['id'] === REQ) : undefined;
  expect(isObject(row), `the verdict has the document.changes row: ${brief(reply)}`).toBe(true);
  const r = row as JsonObject;
  const unchanged = r['unchanged'];
  const shown = brief({ ...r, unchanged: Array.isArray(unchanged) ? `${unchanged.length} IDs` : unchanged });
  expect(r['result'], `the revision that changes only ${DOOR} passes within [${DOOR}]: ${shown}`).toBe('PASS');
  expect(r['changed'], `the row lists ${DOOR} changed: ${shown}`).toEqual([DOOR]);
  expect([r['created'], r['removed']], `the row lists nothing created or removed: ${shown}`).toEqual([[], []]);
  expect(Array.isArray(unchanged) ? unchanged.length : null, `the row lists the other ${ITEMS - 1} items unchanged: ${shown}`).toBe(ITEMS - 1);
  const timing = r['timing'];
  const ms = isObject(timing) ? timing['check_ms'] : undefined;
  expect(typeof ms === 'number' && Number.isFinite(ms) && ms > 0, `the row reports its own time, timing.check_ms: ${shown}`).toBe(true);
  return ms as number;
}

export function releaseBin(dir: string): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0' };
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', SHOW, '--bin', SHOW], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  expect(built.error?.message ?? '', 'cargo runs').toBe('');
  expect(built.status, `cargo build --locked --release -p ${SHOW} --bin ${SHOW}: ${(built.stderr ?? '').slice(-4000)}`).toBe(0);
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  const bin = join(dir, `${SHOW}-release`);
  copyFileSync(join(target, 'release', SHOW), bin);
  return bin;
}
