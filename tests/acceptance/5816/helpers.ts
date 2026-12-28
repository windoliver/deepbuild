import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import {
  REPO, arr, at, callsFor, num, obj, shown, str,
  type F32Image, type Fixture, type Held, type JsonObject, type JsonValue,
} from '../458/relations/helpers.ts';

export const AC = {
  1: 'AC1 #5816.17d688a6',
  2: 'AC2 #5816.fab85d87',
} as const;

export const TIMEOUT = 3_600_000;

export const HALF_BEFORE_EXPOSURE = 'exposed_half_before_exposure';

export const LIGHT_LEVEL = 'parity/relation/light-level.scene';

export const BASE_RESULTS: Record<string, string> = {
  'parity/relation/exposure-doubles.scene': 'PASS',
  'parity/relation/lights-add.scene': 'PASS',
  'parity/relation/ortho-shift.scene': 'PASS',
  'parity/relation/sphere-turn.scene': 'PASS',
  'parity/relation/occluder-never-brightens.scene': 'PASS',
  'parity/relation/instances-keep-hash.scene': 'PASS',
  'parity/relation/translation.scene': 'PASS',
};

export const BASE_FRAMES: Record<string, Record<string, string>> = {
  'Apple M5 Max': {
    'light-level/base': '379f3cdd1570cee04d126eaf221f9f96748dce0f7761676ac68407a7f37932e8',
    'light-level/scaled': '706fdf13d91923715f4aa856265aabde41ad0585a1e8551d6fa049dc6c383651',
    'exposure-doubles/base': 'd7b96ea53fced40b0a91597369e8d25d9eea381487755f1ded66e7de3d353cc6',
    'exposure-doubles/up': '3393ceba32cdc836452c343d8015fc51841e1e16443257ff4bc8afdd98ace447',
  },
};

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
const CARGO = ['build', '--locked', '--bin', 'deep-gpu'];

export function useDeepGpu(): () => string {
  let dir = '';
  let made = { bin: '', error: '' };
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-5816-bin-'));
    const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    const run = spawnSync('cargo', CARGO, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
    const error = run.error ? `cargo could not run: ${run.error.message}` : run.status !== 0 ? `cargo ${CARGO.join(' ')} failed:\n${(run.stderr ?? '').slice(-4000)}` : '';
    const bin = join(dir, exe('deep-gpu'));
    if (error === '') copyFileSync(join(targetDir(), 'debug', exe('deep-gpu')), bin);
    made = { bin, error };
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(made.error, `deep-gpu is built: cargo ${CARGO.join(' ')}`).toBe('');
    return made.bin;
  };
}

export const fullLaneCall = (out: string): JsonObject => ({ call: 'full_lane', store: join(out, 'goldens'), configured: {} });

export interface LaneRow { fixture: string; result: string; reason: string }
export function laneRows(reply: JsonObject, what: string): LaneRow[] {
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  expect(reply['lane'], `${what}: the reply is the full lane's`).toBe('full');
  return arr(reply['fixtures'], `${what}: fixtures`).map((row, i) => {
    const r = obj(row, `${what}: fixtures[${i}]`);
    return { fixture: str(r['fixture'], `${what}: fixtures[${i}].fixture`), result: str(r['result'], `${what}: fixtures[${i}].result`), reason: typeof r['reason'] === 'string' ? r['reason'] : '' };
  });
}
export function laneRow(rows: readonly LaneRow[], fixture: string, what: string): LaneRow {
  const row = rows.find((r) => r.fixture === fixture);
  expect(row, `${what}: the full lane lists ${fixture} (it lists ${rows.map((r) => r.fixture).join(', ')})`).toBeDefined();
  return row!;
}

export function parityFullLane(out: string): LaneRow[] {
  const args = [join(REPO, 'scripts', 'parity-suite.mjs'), 'run', 'full', '--store', join(out, 'store')];
  const run = spawnSync(process.execPath, args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const lines = (run.stdout ?? '').split('\n').filter((l) => l.trim() !== '');
  const record = obj(JSON.parse(lines.at(-1) ?? 'null') as JsonValue, `node scripts/parity-suite.mjs run full: its record (status ${run.status}; stderr ${(run.stderr ?? '').slice(-2000)})`);
  expect(record['lane'], 'the record is the full lane\'s').toBe('full');
  return arr(record['rows'], 'the full lane\'s rows').map((row, i) => {
    const r = obj(row, `rows[${i}]`);
    const twins = Array.isArray(r['twins']) ? r['twins'].map((t) => shown(t, 200)).join(', ') : 'none';
    return { fixture: str(r['fixture'], `rows[${i}].fixture`), result: str(r['verdict'], `rows[${i}].verdict`), reason: `${typeof r['reason'] === 'string' ? r['reason'] : ''}; twins ${twins}` };
  });
}

export function keptProblems(rows: readonly LaneRow[]): string[] {
  const problems: string[] = [];
  for (const [fixture, result] of Object.entries(BASE_RESULTS)) {
    const row = rows.find((r) => r.fixture === fixture);
    if (!row) problems.push(`${fixture}: the full lane no longer lists it; the base gives it ${result}`);
    else if (row.result !== result) problems.push(`${fixture}: reads ${row.result}, the base gives it ${result}: ${row.reason}`);
  }
  for (const row of rows) {
    if (row.fixture === LIGHT_LEVEL || row.fixture in BASE_RESULTS) continue;
    if (row.result !== 'PASS') problems.push(`${row.fixture}: reads ${row.result}, where the relations the full lane holds pass: ${row.reason}`);
  }
  return problems;
}

export const withinBound = (a: number, b: number, rel: number): boolean => Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b));

const numbersIn = (text: string): number[] => [...text.matchAll(/-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?/g)].map((m) => Number(m[0])).filter(Number.isFinite);
const names = (text: string, value: number): boolean => numbersIn(text).some((n) => (value === 0 ? n === 0 : withinBound(n, value, 1e-6)));
export const namesPixel = (text: string, [x, y]: readonly [number, number]): boolean => new RegExp(`\\(\\s*${x}\\s*,\\s*${y}\\s*\\)`).test(text);

export function firstPixel(h: Held, what: string): [number, number] {
  const first = obj(h.first ?? undefined, `${what}: first`);
  expect(first['target'], `${what}: first names the exposed target`).toBe('exposed');
  const pixel = arr(first['pixel'], `${what}: first.pixel`).map((v, i) => num(v, `${what}: first.pixel[${i}]`));
  expect(pixel.length, `${what}: first.pixel is [x, y]`).toBe(2);
  return [pixel[0]!, pixel[1]!];
}

export function channelsNamed(reason: string, [x, y]: readonly [number, number], scaled: F32Image, base: F32Image, rel: number): number[] {
  return [0, 1, 2].filter((c) => !withinBound(at(scaled, x, y, c), at(base, x, y, c), rel) && names(reason, at(scaled, x, y, c)) && names(reason, at(base, x, y, c)));
}

export function shownFrameCalls(out: string, fixtures: readonly Fixture[]): { names: string[]; calls: JsonObject[] } {
  const names: string[] = []; const calls: JsonObject[] = [];
  for (const f of fixtures) {
    const sides = obj(callsFor(out, f).relation['sides'], `${f.relation}: sides`);
    for (const side of Object.keys(f.sides)) {
      const s = obj(sides[side], `${f.relation}: sides.${side}`);
      names.push(`${f.relation}/${side}`);
      calls.push({ call: 'view3d', doc: s['doc']!, look: s['look']!, size: f.size, class: 'live', fps: f.fps, from: f.frame, frames: 1, capture: 'every', targets: ['final'] });
    }
  }
  return { names, calls };
}

export function adapterName(reply: JsonObject): string {
  const adapter = reply['adapter'];
  return str(typeof adapter === 'object' && adapter !== null && !Array.isArray(adapter) ? adapter['name'] : adapter, 'the adapter call: adapter.name');
}

export function vitestFile(root: string, file: string, out: string): { passed: string[]; failed: string[]; tail: string } {
  const report = join(out, 'report.json');
  const run = spawnSync(process.execPath, [join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--root', root, file, '--no-file-parallelism', '--testTimeout=600000', '--reporter=json', `--outputFile=${report}`], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const tail = `${(run.stdout ?? '').slice(-3000)}\n${(run.stderr ?? '').slice(-3000)}`;
  if (!existsSync(report)) return { passed: [], failed: [`${file}: no report (status ${run.status}): ${tail}`], tail };
  const json = obj(JSON.parse(readFileSync(report, 'utf8')) as JsonValue, 'the report');
  const passed: string[] = []; const failed: string[] = [];
  for (const result of arr(json['testResults'], 'the report: testResults')) {
    for (const a of arr(obj(result, 'a file result')['assertionResults'], 'assertionResults')) {
      const t = obj(a, 'an assertion result');
      const title = str(t['title'], 'a test title');
      if (t['status'] === 'passed') passed.push(title);
      else failed.push(`${title}: ${String(t['status'])}: ${shown(t['failureMessages'], 1500)}`);
    }
  }
  return { passed, failed, tail };
}
