import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 3_600_000;
export const AC = {
  1: 'AC1 #1192.9aba7854', 2: 'AC2 #1192.1195f44d', 3: 'AC3 #1192.eabf6b49', 4: 'AC4 #1192.0d4e5ef8', 5: 'AC5 #1192.9916e434',
  6: 'AC6 #1192.9e711389', 7: 'AC7 #1192.6bc9f78a', 8: 'AC8 #1192.51b72993', 9: 'AC9 #1192.0d2beb28',
} as const;
export type Planted = 'antimeridian_drop' | 'row_drawn_twice' | 'heat_domain_per_frame' | 'count_label_rounds';

export const show = (value: unknown, n = 1500): string => (JSON.stringify(value) ?? String(value)).slice(0, n);
export const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');
export const isObject = (value: JsonValue | undefined): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value);
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${show(value, 600)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${show(value, 600)}`).toBe(true);
  return value as JsonValue[];
}
export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${show(value)}`).toBe(true);
  return value as number;
}
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${show(value)}`).toBe('string');
  return value as string;
}
export const strings = (value: JsonValue | undefined, what: string): string[] => arr(value, what).map((v) => str(v, `an entry of ${what}`));
export const numbers = (value: JsonValue | undefined, what: string): number[] => arr(value, what).map((v) => num(v, `an entry of ${what}`));
export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}
export function plantedFails(failures: readonly string[], names: string, planted: Planted): void {
  expect(failures.length, `the planted ${planted} fails this criterion`).toBeGreaterThan(0);
  expect(failures.join('\n'), `the planted ${planted}'s failure names ${names}`).toContain(names);
}

const temps: string[] = [];
export function temp(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), `deep-1192-${prefix}-`));
  temps.push(dir);
  return dir;
}
export function removeTemps(): void {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
}

type Bin = 'deep-canvas-render' | 'deep-gpu' | 'deep-show';
const FEATURES: Record<Bin, string[]> = { 'deep-canvas-render': [], 'deep-gpu': [], 'deep-show': ['--no-default-features', '--features', 'full'] };
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
const made = new Map<string, string>();
export function binary(name: Bin, release = false): string {
  const key = `${name}${release ? ' release' : ''}`;
  const known = made.get(key);
  if (known) return known;
  const args = ['cargo', 'build', '--locked', ...(release ? ['--release'] : []), '--bin', name, ...FEATURES[name]];
  const env: NodeJS.ProcessEnv = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', NO_COLOR: '1', PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` };
  const run = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  expect(run.error, `scripts/lease ${args.join(' ')} ran`).toBeUndefined();
  const said = (run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking/.test(l)).join('\n').slice(-4000);
  expect(run.status, `scripts/lease ${args.join(' ')} built:\n${said}`).toBe(0);
  const copy = join(temp('bin'), name);
  copyFileSync(join(targetDir(), release ? 'release' : 'debug', name), copy);
  made.set(key, copy);
  return copy;
}

function jsonLines(bin: string, args: string[], inputs: JsonValue[], what: string): JsonObject[] {
  const run = spawnSync(bin, args, { cwd: REPO, input: `${inputs.map((i) => JSON.stringify(i)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 2_400_000, killSignal: 'SIGKILL' });
  expect((run.error as NodeJS.ErrnoException | undefined)?.code, `${what} finished within its timeout`).not.toBe('ETIMEDOUT');
  expect(run.error, `${what} ran`).toBeUndefined();
  expect(run.status, `${what} exits 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const out = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(out.length, `${what}: one answer line per input line`).toBe(inputs.length);
  return out.map((l, i) => obj(JSON.parse(l) as JsonValue, `${what}: answer ${i}`));
}

type Command = 'geometry' | 'check' | 'labels' | 'raster';
export function renderAnswers(command: Command, inputs: JsonObject[], planted?: Planted): JsonObject[] {
  const lines = inputs.map((input) => (planted ? { ...input, planted } : input));
  return jsonLines(binary('deep-canvas-render'), [command], lines, `deep-canvas-render ${command}${planted ? ` with planted ${planted}` : ''}`);
}
export function render(command: Exclude<Command, 'check'>, inputs: JsonObject[], planted?: Planted): JsonObject[] {
  return renderAnswers(command, inputs, planted).map((answer, i) => {
    expect(answer['ok'], `deep-canvas-render ${command}: answer ${i} is accepted, got ${show(answer, 2500)}`).toBe(true);
    return answer;
  });
}
export interface Issue { code: string; severity: string; ids: string[]; actual: JsonObject; raw: JsonObject }
export interface Checked { ok: boolean; issues: Issue[]; numbers: JsonObject[] }
export function checked(input: JsonObject, planted?: Planted): Checked {
  const [answer] = renderAnswers('check', [input], planted);
  const issues = arr(answer!['issues'], 'the check\'s issues').map((v) => {
    const raw = obj(v, 'an issue');
    return { code: String(raw['code']), severity: String(raw['severity']), ids: Array.isArray(raw['ids']) ? raw['ids'].map(String) : [], actual: isObject(raw['actual']) ? raw['actual'] : {}, raw };
  });
  return { ok: answer!['ok'] === true, issues, numbers: arr(answer!['numbers'], 'the check\'s numbers').map((n) => obj(n, 'a number')) };
}
export const errorsOf = (check: Checked): string[] => check.issues.filter((i) => i.severity === 'error').map((i) => show(i.raw, 600));

export function gpu(out: string, calls: JsonObject[], release = false): JsonObject[] {
  const [answer] = jsonLines(binary('deep-gpu', release), ['run'], [{ out, calls }], 'deep-gpu run');
  expect(answer!['ok'], `deep-gpu run accepted the scenario: ${show(answer, 3000)}`).toBe(true);
  const replies = arr(answer!['replies'], 'deep-gpu run: replies').map((r, i) => obj(r, `deep-gpu run: replies[${i}]`));
  expect(replies.length, 'deep-gpu run: one reply per call').toBe(calls.length);
  return replies;
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`these frames are drawn on macOS's Metal device; this is ${process.platform}`);
}
interface Load { load: number; cores: number }
export const loadNow = (): Load => ({ load: loadavg()[0]!, cores: availableParallelism() });

export type Vec = number[];
export interface Cluster { key: string; count: number; sum: number; at: Vec; members: string[] }
export interface Clustered { bucket: number; clusters: Cluster[]; singles: string[]; places: Record<string, Vec> }
export function clusteredOf(row: JsonObject, what: string): Clustered {
  return {
    bucket: num(row['bucket'], `${what}: bucket`),
    clusters: arr(row['clusters'], `${what}: clusters`).map((v, i) => {
      const c = obj(v, `${what}: clusters[${i}]`);
      return {
        key: str(c['key'], `${what}: clusters[${i}].key`), count: num(c['count'], `${what}: clusters[${i}].count`), sum: num(c['sum'], `${what}: clusters[${i}].sum`),
        at: numbers(c['at'], `${what}: clusters[${i}].at`), members: strings(c['members'], `${what}: clusters[${i}].members`),
      };
    }),
    singles: strings(row['singles'], `${what}: singles`),
    places: Object.fromEntries(Object.entries(obj(row['places'], `${what}: places`)).map(([key, at]) => [key, numbers(at, `${what}: places.${key}`)])),
  };
}
export const countedRows = (c: Clustered): number => c.clusters.reduce((sum, { count }) => sum + count, 0) + c.singles.length;
export const distance = (a: Vec, b: Vec): number => Math.hypot(...a.map((v, i) => v - b[i]!));
export const meanOf = (points: Vec[]): Vec => points[0]!.map((_, axis) => points.reduce((sum, p) => sum + p[axis]!, 0) / points.length);
