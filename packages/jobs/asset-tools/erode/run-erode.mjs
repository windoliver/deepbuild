import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { ORDER, erode } from './erode.mjs';
import { ln } from './maths.mjs';
import { Refused, readInput } from './plate.mjs';
import { encodeGrey16 } from './png16.mjs';

const DROPLETS_CAP = 4_000_000;

function number(stage, p, name, { min = -Infinity, max = Infinity, above, fallback } = {}) {
  const v = p[name] ?? fallback;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (above !== undefined && v <= above)) throw new Refused(`${stage}.${name} is ${JSON.stringify(p[name])}, not a number${above !== undefined ? ` above ${above}` : ''}${min > -Infinity ? ` from ${min}` : ''}${max < Infinity ? ` to ${max}` : ''}`);
  return v;
}

function whole(stage, p, name, max = Number.MAX_SAFE_INTEGER) {
  const v = p[name];
  if (!Number.isInteger(v) || v < 0 || v > max) throw new Refused(`${stage}.${name} is ${JSON.stringify(v)}, not a whole number up to ${max}`);
  return v;
}

function stageOf(name, p) {
  if (p === undefined || p === 'none') return 'none';
  if (typeof p !== 'object' || p === null || Array.isArray(p)) throw new Refused(`${name} is neither \`none\` nor its settings`);
  const tolerance = p.tolerance === undefined ? {} : { tolerance: number(name, p, 'tolerance', { above: 0 }) };
  if (name === 'fluvial') {
    return { k: number(name, p, 'k', { above: 0 }), m: number(name, p, 'm', { min: 0, fallback: 0.5 }), uplift: number(name, p, 'uplift', { fallback: 0 }), dt: number(name, p, 'dt', { above: 0 }), steps: whole(name, p, 'steps'), ...tolerance };
  }
  if (name === 'thermal') {
    return { talus: number(name, p, 'talus', { above: 0, max: 89.999, fallback: 35 }), rate: number(name, p, 'rate', { min: 0, max: 1, fallback: 0.5 }), steps: whole(name, p, 'steps'), ...tolerance };
  }
  const seed = p.seed;
  if (!(Number.isInteger(seed) && seed >= 0) && !(typeof seed === 'string' && /^\d+$/.test(seed) && BigInt(seed) < 1n << 64n)) throw new Refused(`droplets.seed is ${JSON.stringify(seed)}, not a whole number below 2^64`);
  return {
    count: whole(name, p, 'count', DROPLETS_CAP), seed,
    capacity: number(name, p, 'capacity', { min: 0, fallback: 4 }), erode: number(name, p, 'erode', { min: 0, max: 1, fallback: 0.3 }), deposit: number(name, p, 'deposit', { min: 0, max: 1, fallback: 0.3 }),
    evaporate: number(name, p, 'evaporate', { min: 0, max: 1, fallback: 0.01 }), radius: number(name, p, 'radius', { above: 0, max: 64, fallback: 3 }),
  };
}

function paramsOf(params) {
  if (typeof params !== 'object' || params === null) throw new Refused('the job has no params');
  const order = params.order ?? ORDER;
  if (!Array.isArray(order) || !order.every((s) => ORDER.includes(s)) || new Set(order).size !== order.length) throw new Refused(`order ${JSON.stringify(order)} isn't a list of fluvial, thermal and droplets, each once at most`);
  return { order, ...Object.fromEntries(ORDER.map((s) => [s, stageOf(s, params[s])])) };
}

function scaled(values, at) {
  const out = new Uint16Array(values.length);
  for (let i = 0; i < values.length; i++) out[i] = Math.round(at(values[i]) * 65535);
  return out;
}

function between(lo, hi) {
  return hi > lo ? (x) => (x - lo) / (hi - lo) : () => 0;
}

function largest(xs) {
  let m = 0;
  for (let i = 0; i < xs.length; i++) if (xs[i] > m) m = xs[i];
  return m;
}

function smallest(xs) {
  let m = Infinity;
  for (let i = 0; i < xs.length; i++) if (xs[i] < m) m = xs[i];
  return m;
}

async function run(params, from) {
  const p = paramsOf(params);
  const input = readInput(from, params);
  const threads = Number(process.env.DEEP_ERODE_THREADS) || Math.min(8, availableParallelism());
  const done = await erode(input, p, { threads, plant: process.env.DEEP_969_PLANT || undefined });
  const { cols, rows, spacing } = input;
  const [lo, hi] = done.range;
  const area = [smallest(done.area), largest(done.area)];
  const [lnLo, lnHi] = area.map(ln);
  const logs = Float64Array.from(done.area, ln);
  const receiver = Array.from(done.receiver, (j, i) => (j < 0 ? i : j));
  const receipt = { size: [cols, rows], spacing, range: [lo, hi], area, stages: done.stages };
  return {
    height: encodeGrey16(cols, rows, scaled(done.heights, between(lo, hi))),
    flow: encodeGrey16(cols, rows, scaled(logs, between(lnLo, lnHi))),
    deposit: encodeGrey16(cols, rows, scaled(done.laid, between(0, largest(done.laid)))),
    receipt: Buffer.from(JSON.stringify(receipt)),
    'height.f64': Buffer.from(done.heights.buffer, done.heights.byteOffset, done.heights.byteLength),
    drainage: Buffer.from(JSON.stringify({ receiver, area: Array.from(done.area) })),
  };
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { params, inputs = {}, out } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
let answer;
try {
  const wrote = await run(params, inputs.from === undefined ? undefined : Buffer.from(inputs.from, 'base64'));
  if (typeof out === 'string' && process.env.DEEP_5329_PLANT !== 'erode_answers_base64') {
    for (const [n, b] of Object.entries(wrote)) writeFileSync(join(out, n), b);
    answer = { files: Object.keys(wrote) };
  } else {
    answer = { outputs: Object.fromEntries(Object.entries(wrote).map(([n, b]) => [n, b.toString('base64')])) };
  }
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  answer = { refused: `erode: ${e.message}` };
}
process.stdout.write(`${JSON.stringify(answer)}\n`);
