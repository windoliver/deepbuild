import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [logic, out] = process.argv.slice(2);
const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const { BURNS, STEER, burnWrites, programOf } = await import(join(root, 'tests', 'acceptance', '212', 'programs.ts'));
const { fingerprint } = await import(join(root, 'scripts', 'benchmark.mjs'));

const median = (values) => { const s = [...values].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const spans = (list, size) => list.map(([at, n]) => ({ at, [size]: n }));
function pieceOf(id, program, params, cls) {
  return { seed: 212, ...(cls ? { class: cls } : {}), assets: { [program.sha]: program.b64 }, items: { [id]: { kind: 'logic@1', params: { program: program.sha, ...params } } } };
}
const slices = pieceOf('slices', programOf('fill_1mb'), { writes: burnWrites, budget: { fuel: 1_000_000, memory: 4 },
  parallel: { blocks: 8, out: spans([['out_at', BURNS.oneMegabyte.stride]], 'stride'), scratch: [], fuel: 500_000 } });
const crowd = pieceOf('crowd', programOf('steer'), { writes: { pos: { type: 'vec2', count: STEER.agents } }, budget: { fuel: STEER.budgetFuel },
  parallel: { blocks: STEER.blocks, out: spans([['npos_at', STEER.stride], ['nvel_at', STEER.stride]], 'stride'), scratch: spans([['scratch_at', STEER.scratchBytes]], 'bytes'), fuel: STEER.blockFuel } }, 'showpiece');
function rows(piece, item, steps, verdict, threads) {
  const call = { call: 'bake', piece, track: [], steps, arrays: [], threads };
  const r = spawnSync(logic, ['--verdict', verdict], { input: `${JSON.stringify(call)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  const reply = JSON.parse((r.stdout ?? '').split('\n')[0] || '{}');
  if (reply.ok !== true || reply.traps.length) throw Error(`the bake under ${verdict} failed: ${JSON.stringify(reply).slice(0, 400)}`);
  return reply.steps.map((s) => s.items[item]);
}
const of = (list, field, from) => median(list.slice(from).map((row) => row[field]));

const load = { start: loadavg()[0] };
const merge = Object.fromEntries(['one_instance', 'copy_on_write'].map((verdict) => {
  const list = rows(slices, 'slices', 200, verdict, verdict === 'copy_on_write' ? 4 : 1);
  return [verdict, { merge_ms_p50: of(list, 'merge_ns', 10) / 1e6, merge_bytes: list[10].merge_bytes }];
}));
const one = rows(crowd, 'crowd', 300, 'one_instance', 1);
const cow = rows(crowd, 'crowd', 300, 'copy_on_write', 4);
load.end = loadavg()[0];
const reading = {
  issue: 212, criterion: '#212.bc3751ef', kind: 'one reading under load, not a budget result', date: new Date().toISOString(), host: fingerprint(), load_1m: load,
  merge_1mb: { limit_ms: 0.1, ...merge },
  copy_on_write_step: { limits: { step_times_one_instance: 0.5, mapping_and_faults_ms: 0.3 }, threads: 4,
    one_instance_wall_ms_p50: of(one, 'wall_ns', 60) / 1e6, copy_on_write_wall_ms_p50: of(cow, 'wall_ns', 60) / 1e6,
    step_times_one_instance: of(cow, 'wall_ns', 60) / of(one, 'wall_ns', 60), mapping_and_faults_ms_p50: of(cow, 'map_ns', 60) / 1e6 },
};
writeFileSync(out, `${JSON.stringify(reading, null, 1)}\n`);
console.log(JSON.stringify(reading, null, 1));
