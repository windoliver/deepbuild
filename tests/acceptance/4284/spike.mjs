import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const SPIKE = 'docs/spikes/4284';
export const WORLDS = ['cart_pole', 'figure_30', 'boxes_800'];
export const WAYS = ['backend', 'wrapper', 'replica'];
export const PART_WAYS = ['wrapper', 'replica'];
export const PARTS = ['backend_step', 'occurrences', 'hash', 'ring', 'logic'];
export const FIXTURES = { free_fall: [4.905, 0.01], projectile: [10.19, 0.01], bounce: [0.81, 0.03], slide: [3.186, 0.03] };
export const STEP_KINDS = ['float', 'integer'];
export const COPIES = [64, 1024, 4096];
export const DESIGN_LINES = '## Proposed design lines';
export const NO_CROSSING = 'none did up to 4,096 copies';

const PRECEDENCE = ['FAIL', 'INVALID', 'BLOCKED', 'INCONCLUSIVE'];
const NAMED = /^(BLOCKED|INCONCLUSIVE|INVALID)\b:?\s*/;
export const stateOf = (problem) => NAMED.exec(problem)?.[1] ?? 'FAIL';

export function holds(tag, problems) {
  if (!problems.length) return;
  const worst = PRECEDENCE.find((state) => problems.some((p) => stateOf(p) === state));
  const first = problems.find((p) => stateOf(p) === worst).replace(NAMED, '');
  const head = `${worst === 'FAIL' ? '' : `${worst}: `}${tag}: ${first}`;
  assert.fail(problems.length > 1 ? `${head}\nall ${problems.length} problems:\n${problems.join('\n')}` : head);
}

const isCount = (n) => Number.isSafeInteger(n) && n > 0;
const isReading = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;
const within = (value, answer, relative) => Math.abs(value - answer) <= relative * Math.abs(answer);
export const rateOf = ({ steps, seconds }) => (isCount(steps) && isReading(seconds) ? steps / seconds : null);

export function readSpike(dir = REPO) {
  const recordPath = join(dir, SPIKE, 'record.json');
  const reportPath = join(dir, SPIKE, 'README.md');
  if (!existsSync(recordPath)) return { problems: [`BLOCKED: no spike record at ${SPIKE}/record.json: the spike hasn't been recorded`] };
  let record;
  try { record = JSON.parse(readFileSync(recordPath, 'utf8')); } catch (error) { return { problems: [`${SPIKE}/record.json is not JSON: ${error.message}`] }; }
  const report = existsSync(reportPath) ? readFileSync(reportPath, 'utf8') : null;
  return { record, report, problems: [...commitProblems(record, dir)] };
}

function commitProblems(record, dir) {
  if (!/^[0-9a-f]{40}$/.test(record?.main ?? '')) return [`the record's main is ${JSON.stringify(record?.main)}, not a full commit hash`];
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  const found = spawnSync('git', ['cat-file', '-e', `${record.main}^{commit}`], { cwd: dir, env });
  return found.status === 0 ? [] : [`BLOCKED: main ${record.main} is not a commit this checkout's git has`];
}

export function rowMachineProblems(record, row, where) {
  const problems = [];
  const machine = record?.machines?.[row?.machine];
  if (!machine) problems.push(`${where} names machine ${JSON.stringify(row?.machine)}, which the record's machines don't hold`);
  else if (machine.blocked) problems.push(`${where} is read on machine ${row.machine}, which the record says is BLOCKED`);
  else if (!machine.model || !isCount(machine.cores)) problems.push(`${where}: machine ${row.machine} gives no model and core count`);
  const load = row?.load;
  if (!load || ![load.start, load.end].every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)) problems.push(`${where} carries no load reading { start, end }`);
  return problems;
}

export function worldProblems(record) {
  const worlds = record?.worlds ?? {};
  const problems = [];
  const want = { cart_pole: [2, 2], figure_30: [30, null], boxes_800: [800, null] };
  for (const [name, [bodies, joints]] of Object.entries(want)) {
    const world = worlds[name];
    if (!world) { problems.push(`the record's worlds leave out ${name}`); continue; }
    if (world.bodies !== bodies) problems.push(`world ${name} has ${world.bodies} bodies, not ${bodies}`);
    if (joints !== null && world.joints !== joints) problems.push(`world ${name} has ${world.joints} joints, not ${joints}`);
  }
  if (worlds.figure_30 && !(isCount(worlds.figure_30.joints) && worlds.figure_30.floor === true)) problems.push('world figure_30 is not on joints on a floor');
  if (worlds.boxes_800 && worlds.boxes_800.asleep !== 0) problems.push(`world boxes_800 has ${worlds.boxes_800.asleep} bodies asleep, not none`);
  return problems;
}

export function tableRows(report) {
  return (report ?? '').split('\n').filter((line) => /^\s*\|/.test(line) && !/^\s*\|[\s:|-]+\|\s*$/.test(line))
    .map((line) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim()));
}
const numbersIn = (cells) => cells.filter((cell) => cell.trim()).map((cell) => Number(cell.replace(/[`*,\s]/g, ''))).filter(Number.isFinite);
const named = (cells, word) => cells.some((cell) => cell.replace(/[`*]/g, '') === word);

export function throughputProblems(record, report) {
  const problems = [...worldProblems(record)];
  if (report === null || report === undefined) problems.push(`BLOCKED: no report at ${SPIKE}/README.md`);
  const rows = Array.isArray(record?.throughput) ? record.throughput : [];
  const shown = tableRows(report);
  for (const world of WORLDS) for (const way of WAYS) for (const span of ['one thread', 'every core']) {
    const where = `the ${span} ${way} row for ${world}`;
    const matching = rows.filter((row) => row.world === world && row.way === way && (span === 'one thread' ? row.threads === 1 : row.threads !== 1));
    if (matching.length !== 1) { problems.push(`${where} is in the record ${matching.length} times, not once`); continue; }
    const [row] = matching;
    const machineProblems = rowMachineProblems(record, row, where);
    problems.push(...machineProblems);
    const cores = record.machines?.[row.machine]?.cores;
    if (span === 'every core' && !machineProblems.length && row.threads !== cores) problems.push(`${where} runs ${row.threads} threads, not the ${cores} cores of ${row.machine}`);
    if ('budget' in row) problems.push(`${where} carries a budget`);
    const rate = rateOf(row);
    if (rate === null) { problems.push(`${where} gives no steps and seconds to work its steps a second from`); continue; }
    if (report === null || report === undefined || machineProblems.length) continue;
    const model = record.machines[row.machine].model;
    const found = shown.find((cells) => named(cells, world) && named(cells, way) && cells.some((cell) => cell.includes(model))
      && numbersIn(cells).includes(row.threads) && numbersIn(cells).some((n) => within(n, rate, 0.01)) && numbersIn(cells).some((n) => Math.abs(n - row.load.start) <= 0.1));
    if (!found) problems.push(`the report's table has no row for ${where} with ${model}, ${row.threads} threads, ${Math.round(rate)} steps a second within 1% and its load ${row.load.start}`);
    else if (found.some((cell) => /budget/i.test(cell))) problems.push(`the report's row for ${where} calls a number a budget`);
  }
  return problems;
}

export function partProblems(record) {
  const problems = [];
  const rows = Array.isArray(record?.parts) ? record.parts : [];
  for (const world of WORLDS) for (const way of PART_WAYS) {
    const where = `the ${way}'s parts for ${world}`;
    const matching = rows.filter((row) => row.world === world && row.way === way);
    if (matching.length !== 1) { problems.push(`${where} are in the record ${matching.length} times, not once`); continue; }
    const [row] = matching;
    problems.push(...rowMachineProblems(record, row, where));
    const parts = row.parts_ns ?? {};
    const missing = PARTS.filter((part) => !(typeof parts[part] === 'number' && parts[part] >= 0));
    const extra = Object.keys(parts).filter((part) => !PARTS.includes(part));
    if (missing.length) problems.push(`${where} leave out ${missing.join(', ')}`);
    if (extra.length) problems.push(`${where} hold ${extra.join(', ')}, which the issue doesn't name`);
    if (!isCount(row.steps) || !isReading(row.whole_ns)) { problems.push(`${where} give no steps and whole time`); continue; }
    if (!isReading(row.start_ns)) problems.push(`${where} give no cost of starting one run`);
    if (missing.length || extra.length) continue;
    const sum = PARTS.reduce((total, part) => total + parts[part], 0);
    if (!within(sum, row.whole_ns, 0.05)) problems.push(`${where} sum to ${sum} ns, not within 5% of the whole ${row.whole_ns} ns (${((sum / row.whole_ns - 1) * 100).toFixed(1)}%)`);
  }
  return problems;
}

function hashGridProblems(entry, where) {
  const { checkpoints, batch, alone } = entry ?? {};
  if (!Array.isArray(checkpoints) || checkpoints.length < 2 || !checkpoints.every((step, i) => isCount(step) && (i === 0 || step > checkpoints[i - 1]))) return [`${where} has no two or more rising checkpoints`];
  const grid = (g) => Array.isArray(g) && g.length >= 2 && g.every((copy) => Array.isArray(copy) && copy.length === checkpoints.length && copy.every((h) => typeof h === 'string' && h.length > 0));
  if (!grid(batch) || !grid(alone) || batch.length !== alone.length) return [`${where} doesn't give two or more copies' hashes at every checkpoint, both in the batch and alone`];
  return [];
}

export const differences = ({ checkpoints, batch, alone }) => batch.flatMap((copy, c) => copy.flatMap((hash, i) => (hash === alone[c][i] ? [] : [{ copy: c, step: checkpoints[i] }])));

export function copyProblems(record) {
  const problems = [];
  const batches = Array.isArray(record?.copies?.batches) ? record.copies.batches : [];
  for (const world of WORLDS) {
    const where = `the batch of ${world}`;
    const matching = batches.filter((entry) => entry.world === world);
    if (matching.length !== 1) { problems.push(`${where} is in the record ${matching.length} times, not once`); continue; }
    const [entry] = matching;
    const machineProblems = rowMachineProblems(record, entry, where);
    problems.push(...machineProblems);
    if (!machineProblems.length && entry.threads !== record.machines[entry.machine].cores) problems.push(`${where} runs ${entry.threads} threads, not every core of ${entry.machine}`);
    const shape = hashGridProblems(entry, where);
    problems.push(...shape);
    if (shape.length) continue;
    for (const { copy, step } of differences(entry)) problems.push(`${where}: copy ${copy} at step ${step} hashes ${entry.batch[copy][entry.checkpoints.indexOf(step)]}, and stepped alone ${entry.alone[copy][entry.checkpoints.indexOf(step)]}`);
  }
  const planted = record?.copies?.planted;
  if (!planted) return [...problems, 'the record keeps no planted batch whose copies share one buffer'];
  if (planted.shares !== 'one_buffer') problems.push(`the planted batch shares ${JSON.stringify(planted.shares)}, not one_buffer`);
  problems.push(...rowMachineProblems(record, planted, 'the planted batch'));
  const shape = hashGridProblems(planted, 'the planted batch');
  if (shape.length) return [...problems, ...shape];
  const differ = differences(planted);
  if (!differ.length) return [...problems, 'the planted batch whose copies share one buffer reads the same as its copies alone: the batch check would not catch it'];
  const failure = String(planted.failure ?? '');
  const copy = Number(/\bcopy (\d+)/.exec(failure)?.[1]);
  const step = Number(/\bstep (\d+)/.exec(failure)?.[1]);
  if (!differ.some((d) => d.copy === copy && d.step === step)) problems.push(`the planted batch's failure ${JSON.stringify(failure)} names no copy and step whose hashes differ; they differ first at copy ${differ[0].copy}, step ${differ[0].step}`);
  return problems;
}

export function fixtureProblems(record) {
  const problems = [];
  const rows = Array.isArray(record?.gpu?.fixtures) ? record.gpu.fixtures : [];
  const second = record?.machines?.second;
  const reference = 'reference';
  for (const [fixture, [answer, tolerance]] of Object.entries(FIXTURES)) for (const kind of STEP_KINDS) {
    const places = kind === 'float' ? [['gpu', reference]] : [['gpu', reference], ['gpu', 'second'], ['cpu_native', reference], ['cpu_wasm32', reference]];
    const hashes = [];
    for (const [on, machine] of places) {
      const where = `${fixture} in ${kind} steps on ${on} of ${machine}`;
      if (machine === 'second' && second?.blocked) { problems.push(`BLOCKED: ${where}: the second machine is BLOCKED: ${second.blocked}`); continue; }
      const matching = rows.filter((row) => row.fixture === fixture && row.steps === kind && row.on === on && row.machine === machine);
      if (matching.length !== 1) { problems.push(`${where} is in the record ${matching.length} times, not once`); continue; }
      const [row] = matching;
      if (!record?.machines?.[machine] || record.machines[machine].blocked) problems.push(`${where} names a machine the record doesn't hold`);
      if (typeof row.measured_m !== 'number' || !within(row.measured_m, answer, tolerance)) problems.push(`${where} reads ${row.measured_m} m, not ${answer} m within ${tolerance * 100}%`);
      const runs = Array.isArray(row.hashes) ? row.hashes : [];
      if (!runs.length || !runs.every((h) => typeof h === 'string' && h.length > 0)) { problems.push(`${where} gives no state hash`); continue; }
      if (kind === 'float') {
        if (runs.length < 2 || new Set(runs).size !== 1) problems.push(`${where} doesn't repeat: its ${runs.length} runs hash ${[...new Set(runs)].join(', ')}`);
        if (row.class !== 'same_machine') problems.push(`${where} computes as ${row.class}, not same_machine`);
      } else {
        if (row.class !== 'exact') problems.push(`${where} computes as ${row.class}, not exact`);
        hashes.push(...runs.map((hash) => ({ hash, where })));
      }
    }
    if (kind === 'integer' && new Set(hashes.map((h) => h.hash)).size > 1) problems.push(`${fixture} in integer steps hashes differently: ${hashes.map((h) => `${h.where} ${h.hash}`).join('; ')}`);
  }
  return problems;
}

export function crossingOf(rows) {
  const faster = rows.filter((row) => rateOf(row.gpu) > rateOf(row.cores));
  if (!faster.length) return null;
  const copies = Math.min(...faster.map((row) => row.copies));
  return { copies, fixtures: faster.filter((row) => row.copies === copies).map((row) => `${row.fixture}/${row.steps}`) };
}

export function crossingProblems(record, report) {
  const problems = [];
  if (report === null || report === undefined) problems.push(`BLOCKED: no report at ${SPIKE}/README.md`);
  const rows = Array.isArray(record?.gpu?.batches) ? record.gpu.batches : [];
  let complete = true;
  for (const fixture of Object.keys(FIXTURES)) for (const kind of STEP_KINDS) for (const copies of COPIES) {
    const where = `${copies} copies of ${fixture} in ${kind} steps`;
    const matching = rows.filter((row) => row.fixture === fixture && row.steps === kind && row.copies === copies);
    if (matching.length !== 1) { problems.push(`${where} are in the record ${matching.length} times, not once`); complete = false; continue; }
    const [row] = matching;
    problems.push(...rowMachineProblems(record, row, where));
    if (rateOf(row.gpu ?? {}) === null || rateOf(row.cores ?? {}) === null) { problems.push(`${where} give no steps and seconds for the GPU and for every core`); complete = false; }
  }
  if (!complete) return problems;
  const crossing = crossingOf(rows);
  const said = record?.gpu?.crossing;
  if (!('crossing' in (record?.gpu ?? {}))) return [...problems, 'the record states no crossing, not even null'];
  if (crossing === null) {
    if (said !== null) problems.push(`the record says the GPU crosses at ${JSON.stringify(said)}, and no row has it step more a second than every core`);
    if (report && !report.includes(NO_CROSSING)) problems.push(`no GPU row steps more a second than every core, and the report doesn't say "${NO_CROSSING}"`);
    return problems;
  }
  if (!said || said.copies !== crossing.copies || !crossing.fixtures.includes(`${said.fixture}/${said.steps}`)) problems.push(`the rows cross first at ${crossing.copies} copies (${crossing.fixtures.join(', ')}); the record says ${JSON.stringify(said)}`);
  else if (report && !(report.includes(said.fixture) && (report.includes(said.copies.toLocaleString('en-US')) || report.includes(String(said.copies))))) problems.push(`the report doesn't state the crossing, ${said.fixture} at ${said.copies} copies`);
  if (report?.includes(NO_CROSSING)) problems.push(`the report says "${NO_CROSSING}", and ${crossing.fixtures.join(', ')} cross at ${crossing.copies}`);
  return problems;
}

export function designLineProblems(report) {
  if (report === null || report === undefined) return [`BLOCKED: no report at ${SPIKE}/README.md`];
  const problems = [];
  const headings = report.split('\n').map((line, i) => ({ line: line.trim(), i })).filter(({ line }) => /^#{1,6}\s/.test(line));
  const last = headings.at(-1);
  if (!last || last.line !== DESIGN_LINES) return [`the report's last heading is ${JSON.stringify(last?.line)}, not "${DESIGN_LINES}"`];
  const tail = report.split('\n').slice(last.i + 1).join('\n');
  const lines = tail.split('\n').filter((line) => /^\s*[-*]\s+\S/.test(line));
  if (lines.length < 4) problems.push(`the proposed design lines hold ${lines.length} lines, not the four the issue asks for`);
  const topics = { 'how a batch runs on every core': /every core/i, 'the size and count past which the GPU is worth building': /GPU/, 'the class such a world takes': /\b(exact|same_machine)\b/, 'where it is refused unless it is exact': /refused/i };
  for (const [topic, pattern] of Object.entries(topics)) if (!pattern.test(tail)) problems.push(`the proposed design lines don't say ${topic}`);
  const verdict = /\b(PASS|PASSES|PASSED|FAIL|FAILS|FAILED|INCONCLUSIVE|INVALID)\b/.exec(report);
  if (verdict) problems.push(`the report gives a verdict, ${verdict[1]}: it is a reading, and nothing in it passes or fails a claim`);
  return problems;
}
