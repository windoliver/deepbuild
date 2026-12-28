import { COPIES, DESIGN_LINES, FIXTURES, PART_WAYS, rateOf, STEP_KINDS, WAYS, WORLDS } from './spike.mjs';

const MACHINE = 'reference';
const CORES = 18;
const LOAD = { start: 41.2, end: 40.6 };
const ONE_THREAD = { cart_pole: 153000, figure_30: 20000, boxes_800: 2100 };
const WAY_SHARE = { backend: 1, wrapper: 0.8, replica: 0.5 };

const hashOf = (world, copy, step) => `${world}-${copy}-${step}`;
const grid = (world, copies, checkpoints) => Array.from({ length: copies }, (_, c) => checkpoints.map((step) => hashOf(world, c, step)));

function record() {
  const throughput = WORLDS.flatMap((world) => WAYS.flatMap((way) => [1, CORES].map((threads) => ({
    world, way, threads, steps: Math.round(ONE_THREAD[world] * WAY_SHARE[way] * (threads === 1 ? 1 : 6) * 10), seconds: 10, machine: MACHINE, load: { ...LOAD },
  }))));
  const parts = WORLDS.flatMap((world) => PART_WAYS.map((way) => ({
    world, way, steps: 12000, whole_ns: 1000, parts_ns: { backend_step: 700, occurrences: 80, hash: 60, ring: 90, logic: 70 }, start_ns: 250000, machine: MACHINE, load: { ...LOAD },
  })));
  const checkpoints = [60, 120, 180];
  const batches = WORLDS.map((world) => ({ world, threads: CORES, checkpoints, batch: grid(world, 36, checkpoints), alone: grid(world, 36, checkpoints), machine: MACHINE, load: { ...LOAD } }));
  const planted = { world: 'cart_pole', threads: CORES, shares: 'one_buffer', checkpoints, batch: grid('cart_pole', 4, checkpoints), alone: grid('cart_pole', 4, checkpoints), failure: 'copy 1 differs from itself stepped alone at step 120', machine: MACHINE, load: { ...LOAD } };
  planted.batch[1][1] = 'shared-buffer';
  planted.batch[1][2] = 'shared-buffer';
  const fixtures = Object.entries(FIXTURES).flatMap(([fixture, [answer]]) => [
    { fixture, steps: 'float', on: 'gpu', machine: MACHINE, measured_m: answer * 1.002, hashes: ['f1', 'f1', 'f1'], class: 'same_machine' },
    ...[['gpu', MACHINE], ['gpu', 'second'], ['cpu_native', MACHINE], ['cpu_wasm32', MACHINE]].map(([on, machine]) => ({ fixture, steps: 'integer', on, machine, measured_m: answer * 0.995, hashes: [`i-${fixture}`], class: 'exact' })),
  ]);
  const batchesOnGpu = Object.keys(FIXTURES).flatMap((fixture) => STEP_KINDS.flatMap((steps) => COPIES.map((copies) => ({
    fixture, steps, copies, gpu: { steps: copies * 1000, seconds: 1 }, cores: { steps: fixture === 'free_fall' && steps === 'float' ? 3000000 : 9000000, seconds: 1 }, machine: MACHINE, load: { ...LOAD },
  }))));
  return {
    main: '0000000000000000000000000000000000000000',
    machines: { reference: { model: 'Mac17,10', chip: 'Apple M5 Max', cores: CORES, gpu: 'Apple M5 Max' }, second: { model: 'Mac15,12', chip: 'Apple M3', cores: 8, gpu: 'Apple M3' } },
    worlds: { cart_pole: { bodies: 2, joints: 2, asleep: 0 }, figure_30: { bodies: 30, joints: 29, floor: true, asleep: 0 }, boxes_800: { bodies: 800, joints: 0, floor: true, asleep: 0 } },
    throughput,
    parts,
    copies: { batches, planted },
    gpu: { fixtures, batches: batchesOnGpu, crossing: { fixture: 'free_fall', steps: 'float', copies: 4096 } },
  };
}

function report(r) {
  const rows = r.throughput.map((row) => `| \`${row.world}\` | ${row.way} | ${row.threads} | ${Math.round(rateOf(row)).toLocaleString('en-US')} | ${r.machines[row.machine].model} | ${row.load.start.toFixed(1)} |`);
  return [
    '# Spike #4284: where a batch of worlds spends its time',
    '',
    '## Steps a second',
    '',
    '| world | way | threads | steps a second | machine | load |',
    '|---|---|--:|--:|---|--:|',
    ...rows,
    '',
    '## The crossing',
    '',
    'The GPU first steps more a second than every core for free_fall in float steps at 4,096 copies.',
    '',
    DESIGN_LINES,
    '',
    '- A batch runs a world a thread on every core and skips the ring and the occurrences no reader asks for.',
    '- A way on the GPU is worth building past 4,096 copies of one-body worlds.',
    '- Such a world takes the class same_machine in float steps and exact in integer steps.',
    '- It is refused where it feeds a check unless it is exact.',
    '',
  ].join('\n');
}

export function wellFormed() {
  const r = record();
  return { record: r, report: report(r) };
}
