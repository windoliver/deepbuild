import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { inconclusive, logicAnswers, logicRelease, prebuild, type JsonObject } from '../212/helpers.ts';

const OVERHEAD = '#3976.788f04e9';
const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '..', '212-redraft-5376');
const AGENTS = 8000;
const WARM_UP = 60;
const TIMED = 600;
const MOST_OVERHEAD = 0.15;
const UNCHECKED = 'rewrite_skips_block_bounds';

prebuild(logicRelease);

const sha256 = (bytes: string | Buffer): string => createHash('sha256').update(bytes).digest('hex');

function crowdPiece(): JsonObject {
  const held = (JSON.parse(readFileSync(join(FIXTURE, 'programs.json'), 'utf8')) as { crowd: { wat_sha256: string; wasm_base64: string } }).crowd;
  expect(held.wat_sha256, 'programs.json holds the bytes assembled from crowd.wat as it stands').toBe(sha256(readFileSync(join(FIXTURE, 'crowd.wat'), 'utf8')));
  const sha = sha256(Buffer.from(held.wasm_base64, 'base64'));
  const parallel = { blocks: 8, out: [{ at: 'agents_at', stride: 16000 }], scratch: [{ at: 'scratch_at', bytes: 16384 }], fuel: 1_000_000 };
  const crowd = { kind: 'logic@1', params: { program: sha, writes: { pos: { type: 'vec2', count: AGENTS } }, budget: { fuel: 1_500_000, memory: 4 }, parallel } };
  return { seed: 212, class: 'showpiece', assets: { [sha]: held.wasm_base64 }, items: { crowd } };
}

interface Bake { hashes: string[]; fuel: number[]; wallMs: number[] }

function crowdBaked(planted: string | undefined, what: string): Bake {
  const call = { call: 'bake', piece: crowdPiece(), track: [], steps: WARM_UP + TIMED, threads: 1, block_order: 'ascending', arrays: [] };
  const [reply] = logicAnswers([call], { verdict: 'one_instance', ...(planted ? { planted } : {}) }, 600_000, logicRelease());
  expect(reply!['ok'], `${what}: the bake runs: ${JSON.stringify(reply).slice(0, 800)}`).toBe(true);
  expect(reply!['traps'], `${what}: no step of the crowd traps`).toEqual([]);
  const rows = (reply!['steps'] as JsonObject[]).map((s) => (s['items'] as JsonObject)['crowd'] as JsonObject);
  expect(rows.length, `${what}: one record a step`).toBe(WARM_UP + TIMED);
  return { hashes: rows.map((r) => r['hash'] as string), fuel: rows.map((r) => r['fuel'] as number), wallMs: rows.map((r) => (r['wall_ns'] as number) / 1e6) };
}

const medianOf = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
const timedMedian = (bake: Bake): number => medianOf(bake.wallMs.slice(WARM_UP));

test(`${OVERHEAD} rewrite-checked valid stores add at most 15% to a step's median wall time over the same stores unchecked on the 8,000-agent fixture`, () => {
  const cores = availableParallelism();
  const start = loadavg()[0]!;
  const unchecked = crowdBaked(UNCHECKED, `--planted ${UNCHECKED}`);
  const checked = crowdBaked(undefined, 'the checked build');
  const end = loadavg()[0]!;
  expect(checked.hashes, 'the checked and unchecked bakes run the same stores to the same step hashes').toEqual(unchecked.hashes);
  const overhead = timedMedian(checked) / timedMedian(unchecked) - 1;
  const reading = {
    cores, load_1m: { start, end },
    unchecked_ms_p50: timedMedian(unchecked), checked_ms_p50: timedMedian(checked), overhead,
    step_fuel: { checked: [Math.min(...checked.fuel), Math.max(...checked.fuel)], unchecked: [Math.min(...unchecked.fuel), Math.max(...unchecked.fuel)] },
  };
  console.log(JSON.stringify(reading));
  if (start > cores || end > cores) inconclusive(`1-minute load ${start.toFixed(1)} to ${end.toFixed(1)} on ${cores} cores; reading ${JSON.stringify(reading)}`);
  expect(overhead, `checked stores' overhead at rest: ${JSON.stringify(reading)}`).toBeLessThanOrEqual(MOST_OVERHEAD);
});
