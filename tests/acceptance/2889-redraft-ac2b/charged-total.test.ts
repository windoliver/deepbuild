import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const BUILD_TIMEOUT = 3_600_000;
const RUN_TIMEOUT = 600_000;
const MS = 1_000_000;
const GRAPH = 'recorded.overlapping@1';
const RECORDED: JsonObject = {
  name: GRAPH,
  stages: 2,
  estimate_ns: 3 * MS,
  runs: [
    [[0, 2 * MS], [1 * MS, 3 * MS], [2.5 * MS, 4 * MS], [4 * MS, 5 * MS]],
    [[0, 2 * MS], [1 * MS, 3 * MS], [6 * MS, 7 * MS], [7 * MS, 8 * MS]],
  ],
};

const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const shown = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 1500);

let build = { bin: '', error: 'not built' };

function buildDeepGpu(): { bin: string; error: string } {
  const args = ['scripts/lease', 'cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'];
  const r = spawnSync('sh', args, {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: {
      ...process.env,
      PATH: existsSync(RUSTUP_BIN) ? `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` : process.env['PATH'],
      CARGO_INCREMENTAL: '0',
      CARGO_PROFILE_DEV_DEBUG: '0',
    },
  });
  if (r.error) return { bin: '', error: `sh ${args.join(' ')} could not run: ${r.error.message}` };
  if (r.status !== 0) return { bin: '', error: `sh ${args.join(' ')} exited ${r.status}:\n${r.stderr.slice(-4000)}` };
  return { bin: join(TARGET, 'debug', 'deep-gpu'), error: '' };
}

function calibrateRecorded(planted?: string): JsonObject {
  expect(build.error, 'deep-gpu builds in debug through scripts/lease').toBe('');
  const out = mkdtempSync(join(tmpdir(), 'deep-2889-ac2b-'));
  try {
    const args = ['run', '--backend', 'noop', ...(planted ? ['--planted', planted] : [])];
    const line = JSON.stringify({ out, calls: [{ call: 'calibrate', recorded: [RECORDED] }] });
    const r = spawnSync(build.bin, args, { cwd: REPO, input: `${line}\n`, encoding: 'utf8', timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
    const name = `deep-gpu ${args.join(' ')}`;
    expect(r.error?.message, `${name} runs and finishes`).toBeUndefined();
    expect(r.status, `${name} exits 0; stdout: ${r.stdout.slice(0, 1500)}; stderr: ${r.stderr.slice(-2000)}`).toBe(0);
    const answer = JSON.parse(r.stdout.trim()) as Json;
    expect(isObject(answer) && answer['ok'], `${name} accepts the scenario: ${shown(answer)}`).toBe(true);
    const replies = (answer as JsonObject)['replies'];
    expect(Array.isArray(replies) && replies.length, `${name} answers the one call: ${shown(answer)}`).toBe(1);
    const reply = (replies as Json[])[0];
    expect(isObject(reply) && reply['code'] === undefined, `calibrate answers the recorded run, not a refusal: ${shown(reply)}`).toBe(true);
    return reply as JsonObject;
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

function recordedRow(reply: JsonObject): JsonObject {
  const graphs = reply['graphs'];
  const row = Array.isArray(graphs) ? graphs.find((g) => isObject(g) && g['name'] === GRAPH) : undefined;
  expect(isObject(row), `calibrate's graphs hold a row for ${GRAPH}: ${shown(graphs)}`).toBe(true);
  return row as JsonObject;
}

function perRun(row: JsonObject, field: string): number[] {
  const v = row[field];
  const ok = Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number' && Number.isFinite(x));
  expect(ok, `${GRAPH}.${field} holds one number per recorded run, 2: ${shown(v)}`).toBe(true);
  return v as number[];
}

function runsChargedAboveTheirExtent(row: JsonObject): string[] {
  const charged = perRun(row, 'charged_total_ns');
  const extent = perRun(row, 'extent_ns');
  return charged.flatMap((total, i) =>
    total > extent[i]! ? [`${GRAPH} run ${i + 1}: charged total ${total} ns is above its extent ${extent[i]} ns`] : []);
}

describe('AC2 #2889.8ee3b041 a recorded run of overlapping passes, calibrated on --backend noop', () => {
  beforeAll(() => {
    build = buildDeepGpu();
  }, BUILD_TIMEOUT);

  it('AC2 #2889.8ee3b041 each run\'s charged total is never above its extent, its last end less its first begin: 5 ms of 5 ms and 5 ms of 8 ms', () => {
    const row = recordedRow(calibrateRecorded());
    expect(runsChargedAboveTheirExtent(row)).toEqual([]);
    expect(perRun(row, 'extent_ns'), 'extents: 5 - 0 ms and 8 - 0 ms').toEqual([5 * MS, 8 * MS]);
    expect(perRun(row, 'charged_total_ns'), 'charged totals: 2 + 1 + 1 + 1 ms each').toEqual([5 * MS, 5 * MS]);
  }, RUN_TIMEOUT);

  it('AC2 #2889.8ee3b041 a planted calibration that charges each pass its whole interval (--planted adds_whole_intervals) charges run 1 6.5 ms over its 5 ms extent and is named for it', () => {
    const row = recordedRow(calibrateRecorded('adds_whole_intervals'));
    expect(runsChargedAboveTheirExtent(row)).toEqual([`${GRAPH} run 1: charged total ${6.5 * MS} ns is above its extent ${5 * MS} ns`]);
  }, RUN_TIMEOUT);
});
