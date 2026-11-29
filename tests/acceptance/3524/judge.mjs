import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const AC = { 1: '#3524.2f00f85c', 2: '#3524.86902329', 3: '#3524.d54279e4', 4: '#3524.28011315', 5: '#3524.235d7447' };
export const VALIDATION_INDIRECT_CALL = 1 << 5;
export const TREES = 100_000;
export const ORBIT_FRAMES = 61;
export const ROUNDS = 5;
export const EVIDENCE = 'docs/evidence/3524';
export const RECORD = `${EVIDENCE}/rounds.json`;
export const HARNESS = 'docs/spikes/3444/run.mjs';
export const DESIGN_FILES = ['docs/canvas-primitives.md', 'docs/technical-design.md'];

const PRECEDENCE = ['FAIL', 'INVALID', 'BLOCKED', 'INCONCLUSIVE'];
const NAMED = /^(BLOCKED|INCONCLUSIVE|INVALID)\b:?\s*/;
export const stateOf = (problem) => NAMED.exec(problem)?.[1] ?? 'FAIL';

export function settle(tag, problems, shown = 24) {
  if (problems.length === 0) return;
  const worst = PRECEDENCE.find((state) => problems.some((p) => stateOf(p) === state));
  const first = problems.find((p) => stateOf(p) === worst).replace(NAMED, '');
  const head = `${worst === 'FAIL' ? '' : `${worst}: `}${tag}: ${first}`;
  assert.fail(problems.length > 1 ? `${head}\nall ${problems.length} findings:\n  ${problems.slice(0, shown).join('\n  ')}` : head);
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const count = (v) => Number.isInteger(v) && v >= 0;
const text = (v) => typeof v === 'string' && v.trim() !== '';
const brief = (v, n = 300) => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const nearestRankMedian = (xs) => [...xs].sort((a, b) => a - b)[Math.max(0, Math.ceil(xs.length / 2) - 1)];
const ms = (x) => `${x.toFixed(4)} ms`;

export function flagProblems(adapter, what, backends = ['metal']) {
  if (!isObj(adapter)) return [`BLOCKED: ${what}: the adapter call gave no reply`];
  if (!backends.includes(adapter.backend)) return [`BLOCKED: ${what}: the device's backend is ${brief(adapter.backend)}, not ${backends.join(' or ')}; without a GPU the flag isn't read`];
  const flags = adapter.instance_flags;
  if (flags === undefined) return [`${what}: the adapter reply holds no instance_flags, so the app's device reports nothing of its instance's indirect validation and the flag isn't read off`];
  if (!count(flags)) return [`INVALID: ${what}: instance_flags is ${brief(flags)}, not the bits of the instance's flags`];
  if ((flags & VALIDATION_INDIRECT_CALL) !== 0) return [`${what}: instance_flags reads ${flags}, read back from the instance: VALIDATION_INDIRECT_CALL (${VALIDATION_INDIRECT_CALL}) is on`];
  return [];
}

export function drawnOf(reply, what) {
  const frames = list(reply?.frames).map((f, i) => ({
    frame: f?.frame ?? i,
    hash: typeof f?.pixel_hash === 'string' ? f.pixel_hash : null,
    clicks: list(f?.clicks).map((c) => (typeof c?.pick === 'string' ? c.pick : null)),
    indirect: Array.isArray(f?.indirect_draws) ? f.indirect_draws.filter(isObj) : null,
    cull: Array.isArray(f?.cull) ? f.cull.filter(isObj) : null,
  }));
  return { frames, problems: frames.length ? [] : [`BLOCKED: ${what}: the reply holds no frame: ${brief(reply)}`] };
}

export function batchesOf(drawn, item, view) {
  return list(drawn?.indirect).filter((d) => d.item === item && d.view === view).map((d) => String(d.batch));
}

export function indirectDrawProblems(drawn, item, view, batches, what) {
  if (!drawn) return [`BLOCKED: ${what}: the frame wasn't drawn`];
  if (drawn.indirect === null) return [`BLOCKED: ${what}: the frame reports no indirect_draws`];
  const found = batchesOf(drawn, item, view);
  return found.length === batches ? [] : [`${what}: ${found.length} indirect draws of ${item} in ${view}, not one for each of its ${batches} batches`];
}

export function clickProblems(drawn, cells, what, only = () => true) {
  if (!drawn) return [`BLOCKED: ${what}: the frame wasn't drawn`];
  if (drawn.clicks.length !== cells.length) return [`BLOCKED: ${what}: ${drawn.clicks.length} clicks were answered, not the ${cells.length} made`];
  return cells.flatMap((cell, i) => (!only(cell) || drawn.clicks[i] === cell.names ? [] : [`${what}: pixel (${cell.at[0]}, ${cell.at[1]}), ${cell.why}: the click names ${drawn.clicks[i] ?? 'nothing'}, not ${cell.names ?? 'nothing'}${cell.ifNot ? `: ${cell.ifNot}` : ''}`]));
}

const unjudged = (problems, why) => problems.map((p) => (stateOf(p) === 'FAIL' ? `INVALID: ${why}: ${p}` : p));

export function fullListProblems({ full, reported, short, unoccluded }, { item, rows, cells }, what) {
  const problems = [];
  const culls = list(reported?.cull).filter((r) => r.item === item && r.view === 'view');
  if (!reported || reported.cull === null) problems.push(`BLOCKED: ${what}: the frame reports no cull`);
  else if (culls.length !== 1 || culls[0].count !== rows) problems.push(`INVALID: ${what}: the fixture's list isn't full: the cull's counts for ${item} in the view are ${brief(culls.map((r) => r.count))}, not one batch whose count is its ${rows} rows`);
  if (typeof full?.hash !== 'string') problems.push(`BLOCKED: ${what}: the frame has no pixel hash`);
  else if (reported && reported.hash !== full.hash) problems.push(`INVALID: ${what}: the frame that reports its cull hashes ${reported.hash}, the same frame without the report ${full.hash}`);
  problems.push(...unjudged(indirectDrawProblems(full, item, 'view', 1, what), 'the fixture is not one batch'));
  problems.push(...unjudged(clickProblems(full, cells, what), 'the fixture doesn\'t draw as it says'));
  problems.push(...unjudged(clickProblems(unoccluded, cells, `${what} with occlusion off`), 'the fixture doesn\'t draw as it says'));
  const batch = batchesOf(full, item, 'view')[0] ?? '?';
  if (short && full && short.hash !== full.hash) problems.push(`batch ${batch} of ${item} in the view: with the count one under its ${rows} rows the frame hashes ${short.hash}, not ${full.hash} as the same elements drawn from the full list: a count within the rows isn't drawn as the compact wrote it`);
  problems.push(...clickProblems(short, cells, `batch ${batch} of ${item} in the view, the list one short`));
  return problems;
}

export function boundProblems(reference, drawn, { item, rows, cells }, what) {
  if (!drawn) return [`BLOCKED: ${what}: the frame wasn't drawn`];
  const batch = batchesOf(drawn, item, 'view')[0] ?? batchesOf(reference, item, 'view')[0] ?? '?';
  const named = `batch ${batch} of ${item} in the view, ${what}`;
  const problems = [];
  if (typeof drawn.hash !== 'string') problems.push(`BLOCKED: ${named}: the frame has no pixel hash`);
  else if (drawn.hash !== reference.hash) problems.push(`${named}: the frame hashes ${drawn.hash}, not ${reference.hash} as the frame drawn with the count at its ${rows} rows`);
  problems.push(...clickProblems(drawn, cells, named, (cell) => cell.names === null));
  return problems;
}

export function rowsDrewProblems(drawn, { item, cells }, what) {
  const batch = batchesOf(drawn, item, 'view')[0] ?? '?';
  return clickProblems(drawn, cells, `batch ${batch} of ${item} in the view, ${what}`, (cell) => cell.names !== null);
}

export function plantFailsProblems(problems, batch, plant) {
  const failures = problems.filter((p) => stateOf(p) === 'FAIL');
  const others = problems.filter((p) => stateOf(p) !== 'FAIL');
  if (others.length) return others;
  if (failures.length === 0) return [`--planted ${plant} passes the check: its frame hashes as the frame drawn with the count at the rows, so no row past the batch's last showed`];
  if (!failures.some((p) => p.includes(`batch ${batch} `))) return [`--planted ${plant} fails the check without naming the batch ${batch}: ${failures[0]}`];
  return [];
}

export function overMaxProblems({ count: counted, kept, rows }, { keeps, max, outRows, sentinel, flagged, cpu }, shown = 5) {
  const problems = [];
  if (counted !== keeps) problems.push(`INVALID: the fixture's count isn't above the max: the compact keeps ${String(counted)} elements, not ${keeps}`);
  if (rows.length !== outRows) problems.push(`the output holds ${rows.length} rows, not ${outRows}`);
  const want = [];
  for (let i = 0; want.length < max && i < flagged.length; i++) if (flagged[i]) want.push(i);
  for (let r = 0, n = 0; r < max && n < shown; r++) {
    if (kept[r] !== want[r]) { problems.push(`INVALID: the compact's row ${r} holds ${String(kept[r])}, the CPU's ${want[r]}`); n++; }
    if (rows[r] !== cpu(want[r])) { problems.push(`row ${r}: the output holds ${String(rows[r])}, the CPU's ${cpu(want[r])}: fewer than max invocations ran`); n++; }
  }
  for (let r = max, n = 0; r < rows.length && n < shown; r++) {
    if (rows[r] !== sentinel) { problems.push(`row ${r}: the output holds ${String(rows[r])}, after the operator's max of ${max}, not the sentinel 0xFFFFFFFF`); n++; }
  }
  return problems;
}

export function suiteProblems(report, files, folder, exit) {
  if (!isObj(report)) return [`BLOCKED: the run of ${folder}/ wrote no report (vitest exited ${String(exit)})`];
  const problems = [];
  for (const file of files) {
    const result = list(report.testResults).find((r) => String(r?.name).endsWith(`/${folder}/${file}`));
    const tests = list(result?.assertionResults);
    if (!result || tests.length === 0) { problems.push(`BLOCKED: ${folder}/${file} didn't run${result?.message ? `: ${String(result.message).split('\n')[0]}` : ''}`); continue; }
    for (const t of tests) {
      if (t.status === 'passed') continue;
      const first = String(list(t.failureMessages)[0] ?? '').split('\n')[0].replace(/^\w*Error: /, '');
      const state = t.status === 'failed' ? stateOf(first) : 'BLOCKED';
      problems.push(`${state === 'FAIL' ? '' : `${state}: `}${folder}/${file}: "${String(t.fullName ?? t.title).slice(0, 160)}" ${t.status === 'failed' ? `failed: ${first.slice(0, 600)}` : `was ${t.status}, not run`}`);
    }
  }
  if (problems.length === 0 && exit !== 0) problems.push(`BLOCKED: the run of ${folder}/ exited ${String(exit)} though its report holds no failure`);
  return problems;
}

export function editedProblems(nameStatus, untracked, folder) {
  const changed = String(nameStatus).split('\n').filter((l) => l.trim() !== '').map((l) => { const [status, ...rest] = l.split('\t'); return `${rest.join('\t')} (${status})`; });
  const added = String(untracked).split('\n').filter((l) => l.trim() !== '').map((l) => `${l} (untracked)`);
  return [...changed, ...added].map((f) => `${f}: ${folder}/ isn't as the merge base has it, so the suite that ran isn't the suite unchanged`);
}

export function sameFramesProblems(name, base, drawn) {
  if (!Array.isArray(base) || base.length === 0) return [`BLOCKED: ${name}: the merge base's frames weren't read`];
  if (!Array.isArray(drawn) || drawn.length !== base.length) return [`${name}: ${list(drawn).length} frames were drawn and the merge base has ${base.length}`];
  return drawn.flatMap((hash, k) => {
    if (typeof hash !== 'string') return [`BLOCKED: ${name}, frame ${k}: the frame has no pixel hash`];
    return hash === base[k] ? [] : [`${name}, frame ${k}: hashes ${hash}, on the merge base ${base[k]}`];
  });
}

export function controlProblems(problems, frame, plant) {
  const unjudged = problems.filter((p) => stateOf(p) !== 'FAIL');
  if (unjudged.length) return unjudged;
  if (!problems.some((p) => p.includes(`frame ${frame}:`))) return [`--planted ${plant} draws frame ${frame} as the merge base does, so the comparison fails on no changed pixel`];
  return [];
}

export function recordedFramesProblems(recording, { machine, sameProgram, mergeBase }) {
  if (!isObj(recording)) return ['BLOCKED: this suite\'s recording of the merge base\'s frames can\'t be read'];
  const problems = [];
  const mine = [machine?.model, machine?.chip, machine?.memoryBytes, machine?.macosBuild];
  const theirs = [recording.machine?.model, recording.machine?.chip, recording.machine?.memoryBytes, recording.machine?.macosBuild];
  if (JSON.stringify(mine) !== JSON.stringify(theirs)) problems.push(`BLOCKED: the merge base's frames were recorded on ${brief(theirs)} and this is ${brief(mine)}: a pixel hash is one machine's; name a built merge base with DEEP_3524_BASE`);
  if (!sameProgram) problems.push(`BLOCKED: the merge base's frames were recorded at ${String(recording.commit).slice(0, 9)}, and this checkout's merge base ${String(mergeBase).slice(0, 9)} holds another program; name a built merge base with DEEP_3524_BASE`);
  if (list(recording.forest?.frames).length !== ORBIT_FRAMES || list(recording.crowd?.frames).length !== 1) problems.push('INVALID: the recording doesn\'t hold the forest\'s 61 frames and the crowd\'s one');
  return problems;
}

const isCommit = (v) => typeof v === 'string' && /^[0-9a-f]{40}$/.test(v);
const inside = (p) => text(p) && !p.startsWith('/') && !p.startsWith('~') && !p.split('/').includes('..') && !/^[A-Za-z]:/.test(p);
const when = (v) => (text(v) ? Date.parse(v) : NaN);
const machineOf = (out) => JSON.stringify([out?.machine?.model ?? null, out?.machine?.chip ?? null, out?.machine?.memoryBytes ?? null, out?.machine?.macosBuild ?? null]);
const SIDES = ['base', 'change'];
const SIDE_NAME = { base: 'the merge base', change: 'the change' };

function runOf(record, round, side, bytesOf, seen) {
  const at = `round ${round}, ${SIDE_NAME[side]}`;
  const ref = record.rounds[round - 1]?.[side];
  if (!isObj(ref)) return { problems: [`BLOCKED: ${at}: the record cites no run`] };
  const problems = [];
  if (!text(ref.command) || !ref.command.includes(`${HARNESS} indirect`)) problems.push(`${at}: command isn't a run of #3444's harness (node ${HARNESS} indirect …)`);
  if (!inside(ref.out)) return { problems: [...problems, `${at}: out ${brief(ref.out)} is not a path inside ${EVIDENCE}/`] };
  if (seen.has(ref.out)) problems.push(`${at}: ${ref.out} is also ${seen.get(ref.out)}'s output; each run has its own`);
  seen.set(ref.out, at);
  const bytes = bytesOf(ref.out);
  if (bytes === null) return { problems: [...problems, `BLOCKED: ${at}: the run's output ${ref.out} is not kept under ${EVIDENCE}/`] };
  if (ref.sha256 !== sha256(bytes)) problems.push(`BLOCKED: ${at}: the sha256 of ${ref.out} is not what the record says, so the output kept is not the one it cites`);
  let out;
  try { out = JSON.parse(bytes.toString('utf8')); } catch (error) { return { problems: [...problems, `${at}: ${ref.out} is not JSON: ${error.message}`] }; }
  if (!isObj(out)) return { problems: [...problems, `${at}: ${ref.out} is not a JSON object`] };
  return { out, at: `${at} (${ref.out})`, problems };
}

function shapeProblems(record, side, out, at) {
  const problems = [];
  if (out.commit !== record[side]) problems.push(`${at}: ran a build of ${brief(out.commit)}, not of the record's ${side} ${record[side]}`);
  if (out.adapter?.backend !== 'metal') problems.push(`BLOCKED: ${at}: ran with adapter.backend ${brief(out.adapter?.backend)}, not on a Mac's GPU; without a GPU the times read BLOCKED`);
  if (!isObj(out.machine) || !text(out.machine.model) || !text(out.machine.macosBuild)) problems.push(`${at}: machine names no model and macosBuild`);
  if (!text(out.binary?.sha256)) problems.push(`${at}: binary.sha256 (the build that ran) is missing`);
  if (Number.isNaN(when(out.started)) || Number.isNaN(when(out.ended)) || when(out.started) > when(out.ended)) problems.push(`${at}: started and ended (ISO 8601, in order) are missing`);
  if (out.forest?.instances !== TREES || out.forest?.frames !== ORBIT_FRAMES) problems.push(`${at}: forest is ${brief(out.forest)}, not #484's ${TREES} trees over its ${ORBIT_FRAMES} frames`);
  if (!Number.isInteger(out.forest?.indirect_draws) || out.forest.indirect_draws < 1) problems.push(`${at}: forest.indirect_draws is not 1 or more, so the run read no indirect draw`);
  const frames = list(out.geometry?.encode_ms_by_frame);
  if (!finite(out.geometry?.encode_ms) || out.geometry.encode_ms <= 0) problems.push(`${at}: geometry.encode_ms (the geometry pass's encode time) wasn't read`);
  else if (frames.length !== ORBIT_FRAMES || !frames.every(finite) || Math.abs(nearestRankMedian(frames) - out.geometry.encode_ms) > 1e-4) problems.push(`${at}: geometry.encode_ms ${out.geometry.encode_ms} is not the median of the run's own ${ORBIT_FRAMES} frames (geometry.encode_ms_by_frame)`);
  if (!count(out.instance_flags)) problems.push(`${at}: instance_flags (the instance's flags, read back from the instance the run drew with) is missing`);
  return problems;
}

function flagSideProblems(side, out, at) {
  if (!count(out.instance_flags)) return [];
  const on = (out.instance_flags & VALIDATION_INDIRECT_CALL) !== 0;
  const validates = out.indirect_validation;
  const problems = [];
  if (on !== (side === 'base')) problems.push(`${at}: read its instance's flags as ${out.instance_flags}: VALIDATION_INDIRECT_CALL was ${on ? 'on' : 'off'}, and on ${SIDE_NAME[side]} it is ${side === 'base' ? 'on' : 'off'}`);
  if (validates !== (side === 'base')) problems.push(`${at}: indirect_validation (whether the app's device validates indirect calls) is ${brief(validates)}, and on ${SIDE_NAME[side]} it is ${side === 'base'}`);
  return problems;
}

function orderProblems(rounds) {
  const problems = [];
  let before = null;
  rounds.forEach((pair, i) => {
    const [first, second] = SIDES.map((side) => ({ side, out: pair[side] })).sort((a, b) => when(a.out.started) - when(b.out.started));
    if (when(first.out.ended) > when(second.out.started)) problems.push(`round ${i + 1}: ${SIDE_NAME[second.side]}'s run started before ${SIDE_NAME[first.side]}'s ended; the runs of a round are taken one after the other`);
    if (before && when(first.out.started) < before.ended) problems.push(`round ${i + 1} started before round ${i} ended; the rounds are taken one after the other`);
    if (before && before.first === first.side) problems.push(`round ${i + 1} ran ${SIDE_NAME[first.side]} first, as round ${i} did: the rounds were not alternated`);
    before = { first: first.side, ended: Math.max(when(first.out.ended), when(second.out.ended)) };
  });
  return problems;
}

function readingProblems(rounds, references) {
  const off = [];
  for (const [i, pair] of rounds.entries()) {
    for (const side of SIDES) {
      const { machine: m, load } = pair[side];
      const at = `round ${i + 1}, ${SIDE_NAME[side]}`;
      const mac = references.find((r) => r.model === m?.model && r.chip === m?.chip && r.memoryBytes === m?.memoryBytes);
      if (!mac) { off.push(`${at} ran on ${brief([m?.model, m?.chip, m?.memoryBytes])}, no reference Mac`); continue; }
      if (m.power !== 'ac' || m.lowPowerMode !== false || m.thermalState !== 'nominal') off.push(`${at} ran with power ${brief(m.power)}, Low Power Mode ${brief(m.lowPowerMode)}, thermal state ${brief(m.thermalState)}`);
      if (!finite(load?.start) || !finite(load?.end)) off.push(`${at} kept no load at its start and end`);
      else if (Math.max(load.start, load.end) > mac.cores) off.push(`${at} ran at a load of ${Math.max(load.start, load.end).toFixed(1)}, above the ${mac.cores} cores`);
    }
  }
  return off;
}

export function roundsProblems(record, { bytesOf, commits, references }) {
  if (record === null) return [`BLOCKED: no record of the five rounds at ${RECORD}: the encode time wasn't read with #3444's harness`];
  if (!isObj(record)) return [`${RECORD} is not a JSON object`];
  const problems = [];
  for (const side of SIDES) {
    if (!isCommit(record[side])) problems.push(`${side} is not the full hash of the commit ${SIDE_NAME[side]}'s build was made from`);
    else if (!commits.has(record[side])) problems.push(`BLOCKED: ${side} ${record[side]} is not a commit this checkout's git has`);
  }
  if (problems.length === 0) {
    if (record.base === record.change || !commits.ancestor(record.base, record.change)) problems.push(`base ${record.base} is not a commit the change ${record.change} was made on: the two sides are not the merge base and the change`);
    if (!commits.ancestor(record.change, commits.head)) problems.push(`change ${record.change} is not this checkout's commit or one before it`);
    if (!commits.onMain(record.base)) problems.push(`base ${record.base} is not a commit of origin/main, so it is no merge base`);
  }
  const cited = list(record.rounds);
  if (cited.length !== ROUNDS) return [...problems, `${cited.length ? '' : 'BLOCKED: '}rounds holds ${cited.length} rounds, not five`];
  const seen = new Map();
  const rounds = [];
  let whole = true;
  for (let round = 1; round <= ROUNDS; round++) {
    const pair = {};
    for (const side of SIDES) {
      const { out, at, problems: read } = runOf(record, round, side, bytesOf, seen);
      problems.push(...read);
      if (!out) { whole = false; continue; }
      const shape = shapeProblems(record, side, out, at);
      problems.push(...shape, ...flagSideProblems(side, out, at));
      if (shape.length) whole = false;
      pair[side] = out;
    }
    rounds.push(pair);
  }
  if (!whole) return problems;
  const all = rounds.flatMap((pair) => SIDES.map((side) => pair[side]));
  if (all.some((out) => machineOf(out) !== machineOf(all[0]))) problems.push(`the ten runs are not from one Mac: ${[...new Set(all.map(machineOf))].join(' and ')}`);
  for (const side of SIDES) if (new Set(rounds.map((pair) => pair[side].binary.sha256)).size !== 1) problems.push(`${SIDE_NAME[side]}'s five runs are not of one build (binary.sha256 differs between them)`);
  if (rounds[0].base.binary.sha256 === rounds[0].change.binary.sha256) problems.push('one build ran both sides (the same binary.sha256), so nothing compares the change with the merge base');
  problems.push(...orderProblems(rounds));
  const differences = rounds.map(({ base, change }) => base.geometry.encode_ms - change.geometry.encode_ms);
  const median = nearestRankMedian(differences);
  const shown = `the merge base's encode time less the change's, round by round: ${differences.map(ms).join(', ')}; their median ${ms(median)}`;
  const off = readingProblems(rounds, references);
  if (off.length) problems.push(`INCONCLUSIVE: ${shown}; a reading, which counts neither way: ${off.slice(0, 4).join('; ')}${off.length > 4 ? `; and ${off.length - 4} more` : ''}`);
  else if (!(median > 0)) problems.push(`the geometry pass's encode time on the forest is not lower than the merge base's: ${shown}`);
  return problems;
}

const DRAW_WORDS = [/indirect/i, /\bbound(?:s|ed)?\b/i, /\bcore\b/i, /instance count/i, /\brows\b/i];
const DISPATCH_WORDS = [/indirect/i, /\bbound(?:s|ed)?\b/i, /\bcore\b/i, /workgroups/i, /`max`/];
const sentencesOf = (file) => file.split('\n').flatMap((paragraph) => paragraph.split(/(?<=[.;])\s+/));

export function designProblems(files) {
  const sentences = files.flatMap(sentencesOf);
  const says = (words) => sentences.some((s) => words.every((w) => w.test(s)));
  const problems = [];
  if (!says(DRAW_WORDS)) problems.push(`no sentence of ${DESIGN_FILES.join(' or ')} says who bounds an indirect draw's count: none holds "indirect", "bounds" (or "bound", "bounded"), "core", "instance count" and "rows" together`);
  if (!says(DISPATCH_WORDS)) problems.push(`no sentence of ${DESIGN_FILES.join(' or ')} says who bounds an indirect dispatch's count: none holds "indirect", "bounds" (or "bound", "bounded"), "core", "workgroups" and \`max\` together`);
  return problems;
}
