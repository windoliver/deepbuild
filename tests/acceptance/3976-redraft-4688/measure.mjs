import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [root, bin] = process.argv.slice(2);
if (!root || !bin) throw Error('usage: node --import pin-load.mjs measure.mjs <repo> <release deep-logic>');
const { fingerprint, idleMark, idleSince, judgeLimit } = await import(pathToFileURL(join(root, 'scripts', 'benchmark.mjs')).href);

const LIMIT = 1.15;
const AGENTS = 8000;
const BLOCKS = 8;
const ITEM = 'crowd';
const WARM_STEPS = 60;
const STEPS = WARM_STEPS + 300;
const ROUNDS = 2;
const RUNS = 5;
const SHORT_STEPS = 12;
const HARNESS = ['--verdict', 'one_instance', '--planted', 'blocks_run_without_restore'];
const SIDES = {
  checked: HARNESS,
  unchecked: [...HARNESS, '--planted', 'rewrite_skips_block_bounds'],
};

function fixturePiece() {
  const text = readFileSync(join(root, 'tests', 'acceptance', '212', 'fixtures', 'steer.wat'), 'utf8');
  const held = JSON.parse(readFileSync(join(root, 'tests', 'acceptance', '212', 'programs.json'), 'utf8'))['steer'];
  if (held?.wat_sha256 !== createHash('sha256').update(text).digest('hex')) throw Error('BLOCKED: tests/acceptance/212/programs.json holds no steer bytes assembled from the 8,000-agent fixture as it stands');
  const sha = createHash('sha256').update(Buffer.from(held.wasm_base64, 'base64')).digest('hex');
  const parallel = { blocks: BLOCKS, out: [{ at: 'npos_at', stride: 16000 }, { at: 'nvel_at', stride: 16000 }], scratch: [{ at: 'scratch_at', bytes: 8192 }], fuel: 700_000 };
  const crowd = { kind: 'logic@1', params: { program: sha, writes: { pos: { type: 'vec2', count: AGENTS } }, budget: { fuel: 1_600_000 }, parallel } };
  return { seed: 212, class: 'showpiece', assets: { [sha]: held.wasm_base64 }, items: { [ITEM]: crowd } };
}

const piece = fixturePiece();

function ask(side, call) {
  const ran = spawnSync(bin, SIDES[side], {
    cwd: root,
    input: `${JSON.stringify(call)}\n`,
    encoding: 'utf8',
    maxBuffer: 1 << 30,
    // deadline: one bake of the fixture's 360 steps takes about a second on a reference Mac; two minutes is a hung engine
    timeout: 120_000,
  });
  if (ran.error || ran.status !== 0) throw Error(`deep-logic ${SIDES[side].join(' ')} exited ${ran.status} ${ran.error?.message ?? ''}: ${(ran.stderr ?? '').slice(-800)}`);
  return JSON.parse(ran.stdout.trim().split('\n')[0]);
}

function bake(side, steps) {
  const reply = ask(side, { call: 'bake', piece, track: [], steps, threads: 1, arrays: [] });
  if (reply.ok !== true) throw Error(`the ${side} bake failed: ${JSON.stringify(reply).slice(0, 800)}`);
  return reply;
}

const rowsOf = (reply) => (Array.isArray(reply.steps) ? reply.steps : []).map((s) => ({ step: s?.step, row: s?.items?.[ITEM] }));

function bakeProblems(side, reply, steps) {
  const out = [];
  const traps = Array.isArray(reply.traps) ? reply.traps : [];
  if (traps.length) out.push(`the ${side} bake trapped on valid stores: ${JSON.stringify(traps).slice(0, 400)}`);
  const rows = rowsOf(reply);
  if (rows.length !== steps) out.push(`the ${side} bake holds ${rows.length} steps, not ${steps}`);
  for (const { step, row } of rows) {
    if (!row || row.failed === true) { out.push(`the ${side} bake, step ${step}: the crowd holds no step or failed`); continue; }
    if (!Array.isArray(row.blocks) || row.blocks.length !== BLOCKS || row.blocks.some((fuel) => !(fuel > 0))) out.push(`the ${side} bake, step ${step}: not every one of the ${BLOCKS} blocks ran: ${JSON.stringify(row.blocks)}`);
    if (!(row.wall_ns > 0)) out.push(`the ${side} bake, step ${step}: no wall_ns`);
  }
  return out;
}

function exportsOf(side) {
  const reply = ask(side, { call: 'web_plan', piece, steps: 1 });
  const item = reply?.request?.items?.find((i) => i?.id === ITEM) ?? reply?.request?.items?.[0];
  if (reply.ok !== true || typeof item?.rewritten !== 'string') throw Error(`the ${side} web_plan gives no rewritten program: ${JSON.stringify(reply).slice(0, 800)}`);
  return WebAssembly.Module.exports(new WebAssembly.Module(Buffer.from(item.rewritten, 'base64'))).map(({ name }) => name);
}

function sameWork() {
  const out = [];
  const checked = exportsOf('checked');
  const unchecked = exportsOf('unchecked');
  if (!checked.includes('sandbox.write_at') || !checked.some((name) => name.startsWith('sandbox.slice.'))) out.push(`the checked program carries no rewrite bounds checks: its exports are ${checked.join(', ')}`);
  if (unchecked.includes('sandbox.write_at') || unchecked.some((name) => name.startsWith('sandbox.slice.'))) out.push(`the unchecked program still carries the rewrite's bounds checks: its exports are ${unchecked.join(', ')}`);
  const a = bake('checked', SHORT_STEPS);
  const b = bake('unchecked', SHORT_STEPS);
  out.push(...bakeProblems('checked', a, SHORT_STEPS), ...bakeProblems('unchecked', b, SHORT_STEPS));
  const [ha, hb] = [rowsOf(a).map(({ row }) => row?.hash), rowsOf(b).map(({ row }) => row?.hash)];
  const differs = ha.findIndex((hash, k) => hash !== hb[k] || typeof hash !== 'string');
  if (differs >= 0) out.push(`the checked and unchecked stores end step ${differs} in different bits (${ha[differs]} and ${hb[differs]}), so they don't do the same work`);
  return out;
}

const median = (values) => {
  const sorted = [...values].sort((x, y) => x - y);
  return sorted[Math.floor(sorted.length / 2)];
};

function timedOf(side) {
  const reply = bake(side, STEPS);
  const problems = bakeProblems(side, reply, STEPS);
  if (problems.length) throw Error(problems.join('; '));
  return rowsOf(reply).filter(({ step }) => step >= WARM_STEPS).map(({ row }) => row.wall_ns);
}

function ratio() {
  const walls = { checked: [], unchecked: [] };
  for (let round = 0; round < ROUNDS; round++) {
    const order = round % 2 ? ['unchecked', 'checked'] : ['checked', 'unchecked'];
    for (const side of order) walls[side].push(...timedOf(side));
  }
  const [checked, unchecked] = [median(walls.checked), median(walls.unchecked)];
  return { ratio: checked / unchecked, checked_ns: checked, unchecked_ns: unchecked };
}

const problems = sameWork();
if (problems.length) {
  console.log(JSON.stringify({ problems }));
  process.exit(0);
}

ratio();
const runs = [];
const readings = [];
const loads = [];
const idle = [];
for (let k = 0; k < RUNS; k++) {
  const start = loadavg()[0];
  const mark = idleMark();
  const began = performance.now();
  const reading = ratio();
  const ms = performance.now() - began;
  idle.push(idleSince(mark));
  loads.push({ start, end: loadavg()[0] });
  runs.push(reading.ratio);
  readings.push({ ...reading, ms });
}
const machine = fingerprint();
const verdict = judgeLimit({ limit: LIMIT, runs, fingerprint: machine, loads, idle });
const fit = judgeLimit({ limit: 1, runs: runs.map(() => 0), fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle });
console.log(JSON.stringify({ problems: [], limit: LIMIT, cores: cpus().length, runs, readings, loads, idle, verdict, fit }));
