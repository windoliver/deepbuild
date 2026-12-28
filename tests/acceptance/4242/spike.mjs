import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const SPIKE = 'docs/spikes/4242';
export const PROBE = 'spikes/4242';
export const WAYS = ['rope', 'force', 'coupling'];
export const ANSWERS = { 2: 3.270, 5: 6.540, 20: 8.876 };
export const RATE_HZ = 120;
export const SUBSTEPS = 4;
export const RUN_STEPS = 60;
export const SEEK_STEP = 30;
export const REFERENCE = 'Mac17,10';
export const DESIGN_DOCS = ['docs/canvas-primitives.md', 'docs/technical-design.md'];
export const CAPS = 'crates/deep-canvas-physics/src/caps.rs';
export const PUT_TO_OWNER = 'put to the owner';
export const CONFIRMED = 'confirmed';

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

const finite = (n) => typeof n === 'number' && Number.isFinite(n);
const positive = (n) => finite(n) && n > 0;
const vector = (v) => Array.isArray(v) && v.length === 3 && v.every(finite);
const sub = (a, b) => a.map((x, i) => x - b[i]);
const norm = (v) => Math.hypot(...v);
const close = (value, want, absolute, relative) => Math.abs(value - want) <= Math.max(absolute, relative * Math.abs(want));
const attached = (path) => typeof path === 'string' && !path.split('/').includes('..') && [`${SPIKE}/`, `${PROBE}/`].some((dir) => path.startsWith(dir));

function gitShow(dir, rev, path) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  const shown = spawnSync('git', ['show', `${rev}:${path}`], { cwd: dir, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  return shown.status === 0 ? shown.stdout : null;
}

export function readSpike(dir = REPO) {
  const at = (path) => join(dir, path);
  const recordPath = `${SPIKE}/record.json`;
  if (!existsSync(at(recordPath))) return { problems: [`BLOCKED: no spike record at ${recordPath}: the spike hasn't been recorded`] };
  let record;
  try { record = JSON.parse(readFileSync(at(recordPath), 'utf8')); } catch (error) { return { problems: [`${recordPath} is not JSON: ${error.message}`] }; }
  const read = (path) => ((attached(path) || path === 'Cargo.lock') && existsSync(at(path)) ? readFileSync(at(path), 'utf8') : null);
  const atMain = (path) => (/^[0-9a-f]{40}$/.test(record?.main ?? '') ? gitShow(dir, record.main, path) : null);
  return { spike: { record, report: read(`${SPIKE}/README.md`), read, atMain }, problems: [] };
}

export function quadraticFit(points) {
  const s = Array(5).fill(0);
  const r = Array(3).fill(0);
  for (const [t, y] of points) {
    for (let k = 0; k < 5; k += 1) s[k] += t ** k;
    for (let k = 0; k < 3; k += 1) r[k] += y * t ** k;
  }
  const m = [[s[0], s[1], s[2], r[0]], [s[1], s[2], s[3], r[1]], [s[2], s[3], s[4], r[2]]];
  for (let col = 0; col < 3; col += 1) {
    const pivot = m.slice(col).reduce((best, row, i) => (Math.abs(row[col]) > Math.abs(m[best][col]) ? col + i : best), col);
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let row = 0; row < 3; row += 1) {
      if (row === col) continue;
      const f = m[row][col] / m[col][col];
      for (let k = col; k < 4; k += 1) m[row][k] -= f * m[col][k];
    }
  }
  return m.map((row, i) => row[3] / row[i]);
}

export const answerOf = ({ m1, m2 }, g) => ((m1 - m2) * g) / (m1 + m2);
export const accelerationOf = (run) => -2 * quadraticFit(run.samples.map((s) => [s.t, s.heavy.p[1]]))[2];
export const stringLengthOf = (run, s) => norm(sub(s.heavy.p, run.ground.heavy)) + norm(sub(s.light.p, run.ground.light));
export const stretchMmOf = (run) => 1000 * Math.max(...run.samples.map((s) => Math.abs(stringLengthOf(run, s) - stringLengthOf(run, run.samples[0]))));
const energyOf = (run, s, g) => run.m1 * (0.5 * norm(s.heavy.v) ** 2 + g * s.heavy.p[1]) + run.m2 * (0.5 * norm(s.light.v) ** 2 + g * s.light.p[1]);
export function driftPercentOf(run, g) {
  const [first, last] = [run.samples[0], run.samples.at(-1)];
  return (100 * (energyOf(run, last, g) - energyOf(run, first, g))) / (run.m1 * g * (first.heavy.p[1] - last.heavy.p[1]));
}
export const errorPercent = (measured, answer) => (100 * (measured - answer)) / answer;
export const angularAccelerationOf = (run) => 2 * quadraticFit(run.samples.map((s) => [s.t, s.b]))[2];
export const workedAngularAcceleration = ({ ratio, torque, inertia_a, inertia_b }) => (ratio * torque) / (inertia_a + ratio * ratio * inertia_b);

export function tableRows(report) {
  return (report ?? '').split('\n').filter((line) => /^\s*\|/.test(line) && !/^\s*\|[\s:|-]+\|\s*$/.test(line))
    .map((line) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim()));
}
const numbersIn = (cells) => cells.flatMap((cell) => (cell.replace(/−/g, '-').replace(/(\d),(?=\d{3}\b)/g, '$1').match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi) ?? []).map(Number));
const plain = (cell) => cell.replace(/[`*]/g, '').trim().toLowerCase();
const rowsNaming = (report, ...words) => tableRows(report).filter((cells) => words.every((word) => cells.some((cell) => plain(cell) === word)));
const showing = (cells, value, absolute, relative) => numbersIn(cells).some((n) => close(n, value, absolute, relative));

const samplesProblems = (samples, where, keys, steps) => {
  if (!Array.isArray(samples) || samples.length !== steps + 1) return [`${where} keeps ${Array.isArray(samples) ? samples.length : 'no'} samples, not one at each of its ${steps + 1} steps from 0`];
  const bad = samples.findIndex((s, k) => !close(s?.t, k / RATE_HZ, 1e-6, 0) || !keys(s));
  return bad === -1 ? [] : [`${where}'s sample ${bad} is not at ${bad}/${RATE_HZ} s with every value it needs`];
};

function worldProblems(spike, path, where) {
  if (!attached(path)) return [`${where} attaches no world under ${SPIKE}/ or ${PROBE}/`];
  const text = spike.read(path);
  if (text === null) return [`BLOCKED: ${where}'s world ${path} isn't there`];
  let world;
  try { world = JSON.parse(text); } catch { return [`${where}'s world ${path} is not JSON`]; }
  const found = (key) => { const stack = [world]; while (stack.length) { const v = stack.pop(); if (v && typeof v === 'object') { if (key in v && !Array.isArray(v)) return v[key]; stack.push(...Object.values(v)); } } return undefined; };
  return found('step_rate') === RATE_HZ && found('substeps') === SUBSTEPS ? [] : [`${where}'s world ${path} steps at ${found('step_rate')} Hz and ${found('substeps')} substeps, not ${RATE_HZ} Hz and ${SUBSTEPS}`];
}

function probeProblems(spike) {
  const probe = spike.record?.probe ?? {};
  const problems = [];
  if (!Array.isArray(probe.source) || !probe.source.length) problems.push('the record attaches no probe source');
  for (const path of probe.source ?? []) if (!attached(path) || !spike.read(path)?.trim()) problems.push(`the probe source ${path} isn't attached under ${SPIKE}/ or ${PROBE}/`);
  const lock = typeof probe.lock === 'string' ? spike.read(probe.lock) : null;
  const versions = [...(lock ?? '').matchAll(/name = "rapier3d"\nversion = "([^"]+)"/g)].map(([, v]) => v);
  if (lock === null) problems.push(`BLOCKED: the probe's lock ${probe.lock} isn't there`);
  else if (versions.length !== 1 || versions[0] !== '0.36.1') problems.push(`the probe's lock ${probe.lock} pins rapier3d ${versions.join(', ') || 'nowhere'}, not 0.36.1 alone`);
  return problems;
}

export function pulleyProblems(spike) {
  const { record, report } = spike;
  const problems = [...probeProblems(spike)];
  if (report === null) problems.push(`BLOCKED: no report at ${SPIKE}/README.md`);
  const g = record?.g;
  if (!positive(g)) return [...problems, 'the record gives no gravity g in m/s²'];
  const runs = Array.isArray(record?.pulley) ? record.pulley : [];
  for (const way of WAYS) for (const [m1, issueAnswer] of Object.entries(ANSWERS)) {
    const where = `the ${way} run at ${m1}:1`;
    const matching = runs.filter((run) => run.way === way && run.m2 === 1 && run.m1 === Number(m1));
    if (matching.length !== 1) { problems.push(`${where} is in the record ${matching.length} times, not once`); continue; }
    const [run] = matching;
    const answer = answerOf(run, g);
    if (!close(answer, issueAnswer, 0.0005, 0)) problems.push(`${where} has the answer ${answer.toFixed(4)} m/s² from its masses and g ${g}, not the issue's ${issueAnswer.toFixed(3)}`);
    problems.push(...worldProblems(spike, run.world, where));
    if (!vector(run.ground?.heavy) || !vector(run.ground?.light)) { problems.push(`${where} gives no ground points for the heavy and the light weight`); continue; }
    const shape = samplesProblems(run.samples, where, (s) => ['heavy', 'light'].every((w) => vector(s[w]?.p) && vector(s[w]?.v)), RUN_STEPS);
    if (shape.length) { problems.push(...shape); continue; }
    const [start] = run.samples;
    const apart = Math.hypot(start.heavy.p[0] - start.light.p[0], start.heavy.p[2] - start.light.p[2]);
    const fixture = close(run.ground.heavy[1], 2, 0.001, 0) && close(run.ground.light[1], 2, 0.001, 0) && close(start.heavy.p[1], 1, 0.001, 0) && close(start.light.p[1], 1, 0.001, 0)
      && close(apart, 0.5, 0.001, 0) && norm(start.heavy.v) <= 1e-6 && norm(start.light.v) <= 1e-6;
    if (!fixture) problems.push(`${where} doesn't start as the fixture: weights at rest 1 m below a pulley 2 m up and 0.5 m apart`);
    if (report === null) continue;
    const acceleration = accelerationOf(run);
    const stretch = stretchMmOf(run);
    const drift = driftPercentOf(run, g);
    const error = errorPercent(acceleration, answer);
    const found = rowsNaming(report, way, `${m1}:1`).some((cells) => showing(cells, acceleration, 0.002, 0.002) && showing(cells, issueAnswer, 0.0005, 0)
      && showing(cells, error, 0.02, 0.01) && showing(cells, stretch, 0.05, 0.01) && showing(cells, drift, 0.01, 0.01));
    if (!found) problems.push(`the report's table has no row for ${where} giving its acceleration ${acceleration.toFixed(3)} m/s² against ${issueAnswer.toFixed(3)}, its error ${error.toFixed(2)}%, its greatest stretch ${stretch.toFixed(2)} mm and its drift ${drift.toFixed(2)}% of the weight's fall`);
  }
  return problems;
}

export function seekProblems(spike) {
  const { record, report } = spike;
  const problems = [];
  if (report === null) problems.push(`BLOCKED: no report at ${SPIKE}/README.md`);
  const model = record?.machine?.model;
  if (model !== REFERENCE) problems.push(`BLOCKED: the step times were read on ${JSON.stringify(model)}, not the reference ${REFERENCE}`);
  const worlds = new Map(WAYS.map((way) => [way, (record?.pulley ?? []).filter((run) => run.way === way).map((run) => run.world)]));
  for (const way of WAYS) {
    const seeks = (record?.seeks ?? []).filter((row) => row.way === way);
    const times = (record?.step_times ?? []).filter((row) => row.way === way);
    if (seeks.length !== 1) problems.push(`the ${way} way's seek is in the record ${seeks.length} times, not once`);
    if (times.length !== 1) problems.push(`the ${way} way's step time is in the record ${times.length} times, not once`);
    if (seeks.length !== 1 || times.length !== 1) continue;
    const [seek] = seeks;
    const [time] = times;
    if (seek.step !== SEEK_STEP) problems.push(`the ${way} way's seek lands at step ${seek.step}, not ${SEEK_STEP}, 0.25 s at ${RATE_HZ} Hz`);
    if (![seek.play, seek.seek].every((h) => typeof h === 'string' && h.length > 0)) { problems.push(`the ${way} way's seek gives no step hash for play and for seek`); continue; }
    if (!worlds.get(way).includes(time.world)) problems.push(`the ${way} way's step time is for ${time.world}, not one of its fixture's worlds`);
    if (!Number.isSafeInteger(time.steps) || time.steps < 1 || !positive(time.seconds)) { problems.push(`the ${way} way's step time gives no steps and seconds`); continue; }
    if (!time.load || ![time.load.start, time.load.end].every((n) => finite(n) && n >= 0)) { problems.push(`the ${way} way's step time carries no load reading { start, end }`); continue; }
    if (report === null) continue;
    const said = seek.play === seek.seek ? 'equal' : 'differs';
    const micros = (time.seconds * 1e6) / time.steps;
    const found = rowsNaming(report, way, said).some((cells) => showing(cells, micros, 0, 0.01) && showing(cells, time.load.start, 0.1, 0));
    if (!found) problems.push(`the report's table has no row for the ${way} way saying its seek to step ${SEEK_STEP} ${said} play by step hash, with ${micros.toPrecision(3)} µs a step and its load ${time.load.start}`);
  }
  return problems;
}

export function gearProblems(spike) {
  const { record, report } = spike;
  const problems = [];
  if (report === null) problems.push(`BLOCKED: no report at ${SPIKE}/README.md`);
  for (const way of WAYS) {
    const rows = (record?.gear ?? []).filter((row) => row.way === way);
    if (rows.length !== 1) { problems.push(`the gear pair's ${way} row is in the record ${rows.length} times, not once`); continue; }
    const [row] = rows;
    if ('cannot' in row) {
      if ('samples' in row) problems.push(`the gear pair's ${way} row both runs and says it can't`);
      if (typeof row.cannot !== 'string' || !row.cannot.trim() || row.cannot.includes('\n')) { problems.push(`the gear pair's ${way} row says it can't in no plain line`); continue; }
      if (report !== null && !rowsNaming(report, way).some((cells) => cells.some((cell) => cell.includes(row.cannot.trim())))) problems.push(`the report's gear table has no row for the ${way} way with its line "${row.cannot.trim()}"`);
      continue;
    }
    if (!(close(Math.abs(row.ratio), 2, 1e-9, 0) || close(Math.abs(row.ratio), 0.5, 1e-9, 0))) problems.push(`the gear pair's ${way} run joins its hinges at ${row.ratio}, not 2:1`);
    if (row.torque !== 1) problems.push(`the gear pair's ${way} run turns its first hinge with ${row.torque} N·m, not 1`);
    if (!positive(row.inertia_a) || !positive(row.inertia_b)) { problems.push(`the gear pair's ${way} run gives no inertia about each hinge's axis`); continue; }
    if (!Array.isArray(row.samples) || row.samples.length < 3) { problems.push(`the gear pair's ${way} run keeps no samples of its second hinge`); continue; }
    const shape = samplesProblems(row.samples, `the gear pair's ${way} run`, (s) => finite(s.b), row.samples.length - 1);
    if (shape.length) { problems.push(...shape); continue; }
    if (report === null) continue;
    const measured = angularAccelerationOf(row);
    const worked = workedAngularAcceleration(row);
    const found = rowsNaming(report, way).some((cells) => showing(cells, measured, 0.001, 0.005) && showing(cells, worked, 0.001, 0.005) && showing(cells, errorPercent(measured, worked), 0.02, 0.01));
    if (!found) problems.push(`the report's gear table has no row for the ${way} way giving its second hinge's ${measured.toFixed(3)} rad/s² against the worked ${worked.toFixed(3)} rad/s², ${errorPercent(measured, worked).toFixed(2)}% off`);
  }
  return problems;
}

const sentences = (text) => text.replace(/\s+/g, ' ');

export function recommendationProblems(spike) {
  const { record, report } = spike;
  const problems = [];
  if (report === null) problems.push(`BLOCKED: no report at ${SPIKE}/README.md`);
  const pick = record?.recommendation;
  const line = record?.design_line;
  if (!pick || !('way' in pick) || !(pick.way === null || WAYS.includes(pick.way))) return [...problems, `the record recommends ${JSON.stringify(pick?.way)}, not one of ${WAYS.join(', ')} or none (null)`];
  if (typeof line?.line !== 'string' || !/kinematic/.test(line.line)) problems.push('the record quotes no design line on these joints running in kinematic mode');
  else {
    const docs = DESIGN_DOCS.map((path) => spike.atMain(path));
    if (docs.every((doc) => doc === null)) problems.push(`BLOCKED: the design at the record's main ${JSON.stringify(record?.main)} can't be read`);
    else if (!docs.some((doc) => doc !== null && sentences(doc).includes(sentences(line.line)))) problems.push(`the design line "${line.line}" is not in ${DESIGN_DOCS.join(' or ')} at ${record.main}`);
  }
  if (pick.way === null) {
    if (typeof pick.why !== 'string' || !pick.why.trim()) problems.push('the record recommends no way and gives no why');
    else if (report !== null && !sentences(report).includes(sentences(pick.why.trim()))) problems.push('the report doesn\'t give why no way holds');
    if (line?.call !== CONFIRMED) problems.push(`no way is recommended, so the design line stays, and the record calls it ${JSON.stringify(line?.call)}, not ${CONFIRMED}`);
    return problems;
  }
  if (line?.call !== PUT_TO_OWNER || typeof line?.proposed !== 'string' || !line.proposed.trim() || line.proposed === line.line) problems.push(`the ${pick.way} way is recommended, so the design line that these joints run only in kinematic mode can't stay, and the record doesn't put it to the owner with a proposed line: ${JSON.stringify(line?.call)}`);
  else if (report !== null && !sentences(report).includes(sentences(line.proposed.trim()))) problems.push('the report doesn\'t put the proposed design line to the owner');
  const names = (list) => Array.isArray(list) && list.length > 0 && list.every((x) => typeof x === 'string' && x.trim());
  if (!names(pick.fields)) problems.push('the recommendation names no document fields');
  if (!names(pick.fixtures)) problems.push('the recommendation names no kit fixtures');
  if (typeof pick.caps !== 'string' || !/\.$/.test(pick.caps.trim())) problems.push('the recommendation gives no caps() sentence');
  else if (sentences(spike.atMain(CAPS) ?? '').includes(sentences(pick.caps.trim()))) problems.push(`the recommended caps() sentence is one ${CAPS} already declares at main: "${pick.caps}"`);
  const draft = typeof pick.draft === 'string' && pick.draft.startsWith(`${SPIKE}/`) ? spike.read(pick.draft) : null;
  if (draft === null) return [...problems, `the recommendation's draft ${JSON.stringify(pick.draft)} isn't under ${SPIKE}/`];
  const firstLine = draft.split('\n').find((l) => l.trim());
  if (!/^# \S/.test(firstLine ?? '')) problems.push(`the draft ${pick.draft} doesn't start with its task's title`);
  if (!/^### Scope\s*$/m.test(draft)) problems.push(`the draft ${pick.draft} has no ### Scope`);
  const criteria = draft.split(/^### Acceptance criteria\s*$/m)[1]?.split(/^#{1,6}\s/m)[0] ?? '';
  if (!/^- \[ \] \S/m.test(criteria)) problems.push(`the draft ${pick.draft} has no ### Acceptance criteria with a box to tick`);
  for (const field of pick.fields ?? []) if (!draft.includes(`\`${field}\``)) problems.push(`the draft doesn't name the field \`${field}\``);
  for (const fixture of pick.fixtures ?? []) if (!draft.includes(`\`${fixture}\``)) problems.push(`the draft doesn't name the kit fixture \`${fixture}\``);
  if (typeof pick.caps === 'string' && !sentences(draft).includes(sentences(pick.caps.trim()))) problems.push('the draft doesn\'t hold the caps() sentence');
  return problems;
}
