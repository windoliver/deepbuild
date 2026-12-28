import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const AC2 = 'AC2 #2889.8ee3b041';
const CARGO_ARGS = ['build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'];
const MS = 1_000_000;
const GRAPH = 'recorded.two_frames@1';
const RECORDED: JsonObject = {
  name: GRAPH,
  stages: 2,
  estimate_ns: 3 * MS,
  runs: [
    [[0, 2 * MS], [1 * MS, 3 * MS], [2.5 * MS, 4 * MS], [4 * MS, 5 * MS]],
    [[0, 1 * MS], [1 * MS, 2 * MS], [3 * MS, 4 * MS], [4 * MS, 5 * MS]],
  ],
};

const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const numbers = (v: JsonValue | undefined, count: number): v is number[] => Array.isArray(v) && v.length === count && v.every((x) => typeof x === 'number' && Number.isFinite(x));

let dir = '';
let buildError = '';
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'deep-2889-ac2a-'));
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const r = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (r.error) buildError = `cargo could not run: ${r.error.message}`;
  else if (r.status !== 0) buildError = `cargo ${CARGO_ARGS.join(' ')} failed:\n${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(0, 4000)}`;
  else copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
}, 3_600_000);
afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

function recordedRow(planted?: 'adds_whole_intervals'): JsonObject {
  expect(buildError, `the binary builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
  const args = ['run', '--backend', 'noop', ...(planted ? ['--planted', planted] : [])];
  const scenario = { out: mkdtempSync(join(dir, 'out-')), calls: [{ call: 'calibrate', recorded: [RECORDED] }] };
  const r = spawnSync(join(dir, 'deep-gpu'), args, { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 300_000, killSignal: 'SIGKILL' });
  const what = `deep-gpu ${args.join(' ')}`;
  expect(r.status, `${what} exited 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(answer) && answer['ok'] === true, `${what} accepted the scenario: ${shown(answer)}`).toBe(true);
  const replies = (answer as JsonObject)['replies'];
  expect(Array.isArray(replies) && replies.length === 1, `${what}: one reply for the one call: ${shown(replies)}`).toBe(true);
  const reply = (replies as JsonValue[])[0];
  expect(isObject(reply) && reply['code'] === undefined, `calibrate read the recorded graph, not refused: ${shown(reply)}`).toBe(true);
  const graphs = (reply as JsonObject)['graphs'];
  const rows = Array.isArray(graphs) ? graphs.filter((g) => isObject(g) && g['name'] === GRAPH) : [];
  expect(rows.length, `calibrate's graphs hold one row for ${GRAPH}: ${shown(graphs)}`).toBe(1);
  return rows[0] as JsonObject;
}

function runsChargedAboveExtent(row: JsonObject): string[] {
  const runs = (RECORDED['runs'] as JsonValue[]).length;
  const charged = row['charged_total_ns'];
  const extent = row['extent_ns'];
  if (!numbers(charged, runs) || !numbers(extent, runs)) return [`${GRAPH} gives no charged total and extent in ns for each of its ${runs} runs: charged_total_ns ${shown(charged)}, extent_ns ${shown(extent)}`];
  return charged.flatMap((c, i) => (c > extent[i]! ? [`${GRAPH} run ${i + 1}: charged total ${c} ns is above its extent ${extent[i]} ns`] : []));
}

describe(`${AC2} a recorded run's charged total is never above its extent, its last end less its first begin`, () => {
  it(`${AC2} the recorded runs at 0-2, 1-3, 2.5-4, 4-5 ms and 0-1, 1-2, 3-4, 4-5 ms charge 5 ms and 4 ms, each within its 5 ms extent`, () => {
    const row = recordedRow();
    expect(runsChargedAboveExtent(row), 'no run charges more than its extent').toEqual([]);
    expect(row['extent_ns'], 'each run spans 0 to 5 ms').toEqual([5 * MS, 5 * MS]);
    expect(row['charged_total_ns'], 'the overlapping run charges 2 + 1 + 1 + 1 ms; the run with a gap 1 + 1 + 1 + 1 ms').toEqual([5 * MS, 4 * MS]);
  });

  it(`${AC2} a planted calibration that charges each pass its whole interval (--planted adds_whole_intervals) charges run 1 6.5 ms against its 5 ms extent, failing the check naming run 1`, () => {
    expect(runsChargedAboveExtent(recordedRow('adds_whole_intervals'))).toEqual([`${GRAPH} run 1: charged total ${6.5 * MS} ns is above its extent ${5 * MS} ns`]);
  });
});
