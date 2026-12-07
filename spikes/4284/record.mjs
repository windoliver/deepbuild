import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const HERE = new URL('.', import.meta.url).pathname;
const DIR = join(HERE, '../../docs/spikes/4284');
const raw = (name) => JSON.parse(readFileSync(join(DIR, 'raw', `${name}.json`), 'utf8'));
const SECOND_BLOCKED = process.env.SECOND_BLOCKED;

const machine = raw('machine');
const throughput = raw('throughput');
const parts = raw('parts');
const copies = raw('copies');
const second = SECOND_BLOCKED ? { machine: { blocked: SECOND_BLOCKED }, fixtures: [] } : raw('second');
const fixtures = [...raw('fixtures').fixtures, ...second.fixtures];
const batches = raw('gpu_batches');

const shape = (name, floor) => {
  const s = machine.shapes[name];
  return { bodies: s.bodies, joints: s.joints, ...(floor ? { floor: s.fixed > 0 } : {}), asleep: s.asleep };
};

const rate = ({ steps, seconds }) => steps / seconds;
const faster = batches.filter((row) => rate(row.gpu) > rate(row.cores));
const least = faster.length ? Math.min(...faster.map((row) => row.copies)) : null;
const first = faster.find((row) => row.copies === least);

const record = {
  main: machine.main,
  machines: {
    reference: machine.reference,
    second: second.machine,
  },
  worlds: { cart_pole: shape('cart_pole', false), figure_30: shape('figure_30', true), boxes_800: shape('boxes_800', true) },
  throughput,
  parts,
  copies,
  gpu: { fixtures, batches, crossing: first ? { fixture: first.fixture, steps: first.steps, copies: first.copies } : null },
};
writeFileSync(join(DIR, 'record.json'), `${JSON.stringify(record, null, 1)}\n`);

const n = (v, digits = 0) => v.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });
const model = record.machines.reference.model;
const lines = [];
lines.push('| world | way | threads | steps a second | machine | load at start | load at end |', '|---|---|--:|--:|---|--:|--:|');
for (const row of throughput) lines.push(`| ${row.world} | ${row.way} | ${row.threads} | ${n(rate(row))} | ${model} | ${row.load.start.toFixed(2)} | ${row.load.end.toFixed(2)} |`);
lines.push('', '| world | way | whole step (ns) | backend step | of it Rapier | occurrences | hash | ring | logic | parts sum | start a run (µs) | load at start |', '|---|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|');
for (const row of parts) {
  const p = row.parts_ns;
  const sum = Object.values(p).reduce((a, b) => a + b, 0);
  lines.push(`| ${row.world} | ${row.way} | ${n(row.whole_ns)} | ${n(p.backend_step)} | ${n(row.backend_step_split_ns.rapier)} | ${n(p.occurrences)} | ${n(p.hash)} | ${n(p.ring)} | ${n(p.logic)} | ${n(sum)} (${((sum / row.whole_ns - 1) * 100).toFixed(1)}%) | ${n(row.start_ns / 1000, 1)} | ${row.load.start.toFixed(2)} |`);
}
lines.push('', '| fixture | steps | on | machine | measured (m) | class | runs | hash of the ten checkpoints |', '|---|---|---|---|--:|---|--:|---|');
for (const row of fixtures) lines.push(`| ${row.fixture} | ${row.steps} | ${row.on} | ${row.machine} | ${row.measured_m.toFixed(4)} | ${row.class} | ${row.hashes.length} | \`${row.hashes[0].split('.').at(-1)}\`${new Set(row.hashes).size === 1 ? '' : ' (runs differ)'} |`);
lines.push('', '| fixture | steps | copies | GPU steps a second | every core steps a second | GPU over every core | load at start |', '|---|---|--:|--:|--:|--:|--:|');
for (const row of batches) lines.push(`| ${row.fixture} | ${row.steps} | ${n(row.copies)} | ${n(rate(row.gpu))} | ${n(rate(row.cores))} | ${(rate(row.gpu) / rate(row.cores)).toFixed(2)}× | ${row.load.start.toFixed(2)} |`);
console.log(lines.join('\n'));
console.error(`crossing: ${JSON.stringify(record.gpu.crossing)}`);
