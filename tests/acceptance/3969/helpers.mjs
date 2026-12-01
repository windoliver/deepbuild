import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CELLS, WALKER } from './fixtures.mjs';
import { sha256 } from './programs.mjs';
import { cellKey, keysOfActive } from './rule.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');

export const CRITERION = { 1: '#3969.896dc71a', 2: '#3969.02678d75', 3: '#3969.4fa27d55', 4: '#3969.6131c09a' };
export const PLANTED_STREAMER = 'cells_commit_on_read_completion';

export const must = (ok, message) => assert.ok(ok, message);
export const blocked = (text) => Error(`BLOCKED: ${text}; this is not a pass`);
const inconclusive = (text) => Error(`INCONCLUSIVE: ${text}; this is not a pass`);
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);
export const brief = (v, n = 700) => (JSON.stringify(v) ?? String(v)).slice(0, n);
function expectNoProblems(problems, what) {
  assert.deepEqual(problems.slice(0, 12), [], `${what}: ${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}\n  ${problems.slice(0, 12).join('\n  ')}\n`);
}

const suppliedByProofRun = process.env.DEEP_BIN_DIR;
const binDir = suppliedByProofRun === undefined ? join(REPO, 'target', 'debug') : resolve(suppliedByProofRun);
const HOMEBREW_RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const builtInThisProcess = new Set();
function suppliedOrBuiltBinary(name) {
  const path = join(binDir, name);
  if (suppliedByProofRun === undefined && !builtInThisProcess.has(name)) {
    const lanesProfile = {
      ...process.env,
      CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0',
      CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0',
      ...(existsSync(HOMEBREW_RUSTUP_BIN) ? { PATH: `${HOMEBREW_RUSTUP_BIN}:${process.env.PATH ?? ''}` } : {}),
    };
    delete lanesProfile.CARGO_TARGET_DIR;
    const built = spawnSync('cargo', ['build', '--locked', '--bin', name], { cwd: REPO, env: lanesProfile, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (built.error || built.status !== 0) throw blocked(`cargo build --locked --bin ${name} failed: ${built.error?.message ?? built.stderr.slice(-3000)}`);
    builtInThisProcess.add(name);
  }
  try {
    accessSync(path, constants.X_OK);
  } catch {
    throw blocked(`${name} is missing or not executable (${suppliedByProofRun === undefined ? 'target/debug' : 'DEEP_BIN_DIR'})`);
  }
  return path;
}

export async function withTemporaryFolder(use) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-3969-'));
  try {
    return await use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const ONE_PROGRAM_MS = 4 * 60_000;
function answersOf(bin, args, lines, name, ms = ONE_PROGRAM_MS) {
  const ran = spawnSync(bin, args, { cwd: REPO, input: `${lines.map((line) => JSON.stringify(line)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 2048 * 1024 * 1024, timeout: ms, killSignal: 'SIGKILL' });
  const code = ran.error?.code;
  if (code === 'ETIMEDOUT') throw inconclusive(`${name} didn't end within ${Math.round(ms / 1000)} s and was stopped by its PID`);
  if (ran.error && code !== 'EPIPE') throw blocked(`${name} couldn't start: ${ran.error.message}`);
  const stdout = ran.stdout ?? '';
  const replies = stdout.split('\n').filter((line) => line !== '').map((line) => {
    try { return JSON.parse(line); } catch { return { ok: false, code: 'bad_output', line: line.slice(0, 600) }; }
  });
  return { name, status: ran.status, signal: ran.signal, replies, stderr: (ran.stderr ?? '').slice(-1500) };
}

function logicAnswers(calls, planted = []) {
  const name = ['deep-logic', ...planted.map((plant) => `--planted ${plant}`)].join(' ');
  return answersOf(suppliedOrBuiltBinary('deep-logic'), planted.flatMap((plant) => ['--planted', plant]), calls, name);
}

export function bakeAnswer(call, tag, planted = []) {
  const ran = logicAnswers([call], planted);
  must(ran.status === 0 && ran.replies.length === 1, `${tag}: ${ran.name} answers the bake and exits 0; it exited ${ran.status ?? ran.signal} after ${ran.replies.length} ${ran.replies.length === 1 ? 'reply' : 'replies'}: ${brief(ran.replies.at(-1) ?? null, 400)} ${ran.stderr}`);
  return ran.replies[0];
}

const HEX_16 = /^[0-9a-f]{16}$/;
const asWritten = (entry) => (isObject(entry) ? { cell: entry.cell, doc: entry.doc, bytes: entry.bytes } : entry);

export function readBake(reply, steps, tag) {
  must(isObject(reply) && reply.ok === true, `${tag}: deep-logic bakes a piece whose ${CELLS} item is a world.cells@1 (ok: true); it answered ${brief(reply)}`);
  assert.deepEqual(list(reply.traps), [], `${tag}: no item traps: ${brief(reply.traps)}`);
  const records = list(reply.steps);
  must(records.length === steps, `${tag}: the bake holds a record for each of its ${steps} steps; it holds ${records.length}`);
  const problems = [];
  const read = records.map((record, step) => {
    const row = record?.items?.[CELLS];
    const walker = record?.items?.[WALKER];
    if (record?.step !== step) problems.push(`record ${step} is of step ${brief(record?.step)}`);
    if (!isObject(row) || !Array.isArray(row.active)) problems.push(`step ${step}: steps[${step}].items.${CELLS}.active is no list: ${brief(row, 200)}`);
    else if (!HEX_16.test(String(row.deep_hash))) problems.push(`step ${step}: steps[${step}].items.${CELLS}.deep_hash is ${brief(row.deep_hash)}, not 16 hex digits`);
    if (!isObject(walker) || !HEX_16.test(String(walker.hash)) || walker.failed !== false) problems.push(`step ${step}: the walker's row is ${brief(walker, 200)}, not a running item's with its step hash`);
    return {
      step,
      active: list(row?.active).map(asWritten),
      cellsDeepHash: row?.deep_hash ?? null,
      itemHashes: { [WALKER]: walker?.hash ?? null },
      arrays: record?.arrays ?? null,
      position: record?.arrays?.[`${WALKER}.pos`]?.[0] ?? null,
    };
  });
  expectNoProblems(problems, `${tag}: every step's record holds the walker's row and the ${CELLS} item's {active, deep_hash}`);
  const checkpoints = Object.keys(isObject(reply.checkpoints) ? reply.checkpoints : {}).sort().flatMap((item) => list(reply.checkpoints[item]).map((c) => ({ item, step: c?.step ?? null, deep_hash: c?.deep_hash ?? null })));
  return { tag, steps: read, checkpoints, late: reply.meters?.[CELLS]?.['cells.late'], meters: reply.meters ?? null };
}

const MOST_CELLS_NAMED = 8;
const cellsNamed = (keys) => (keys.length === 0 ? 'no cell' : `${keys.slice(0, MOST_CELLS_NAMED).join(', ')}${keys.length > MOST_CELLS_NAMED ? ` and ${keys.length - MOST_CELLS_NAMED} more` : ''}`);
export function firstStepOffTheRule(bake, byRule) {
  for (let step = 0; step < byRule.length; step++) {
    const got = bake.steps[step]?.active ?? [];
    const want = byRule[step];
    if (JSON.stringify(got) === JSON.stringify(want)) continue;
    const gotKeys = keysOfActive(got) ?? [], wantKeys = want.map((entry) => cellKey(entry.cell));
    const missing = wantKeys.filter((key) => !gotKeys.includes(key));
    const extra = gotKeys.filter((key) => !wantKeys.includes(key));
    const misread = want.filter((entry) => {
      const held = got.find((other) => Array.isArray(other?.cell) && cellKey(other.cell) === cellKey(entry.cell));
      return held !== undefined && (held.doc !== entry.doc || held.bytes !== entry.bytes);
    }).slice(0, 2).map((entry) => {
      const held = got.find((other) => cellKey(other.cell) === cellKey(entry.cell));
      return `${cellKey(entry.cell)} holds {doc: ${brief(held.doc, 20)}, bytes: ${brief(held.bytes)}} where its file on the disk is ${entry.bytes} bytes of SHA-256 ${entry.doc.slice(0, 16)}`;
    });
    const said = [];
    if (missing.length) said.push(`lacks ${cellsNamed(missing)}`);
    if (extra.length) said.push(`holds ${cellsNamed(extra)} too`);
    if (misread.length) said.push(misread.join('; '));
    if (!said.length) said.push(`lists ${cellsNamed(gotKeys)} where the order by cx then cz is ${cellsNamed(wantKeys)}`);
    return { step, missing, extra, said: `step ${step}: the active set ${said.join(', and ')} (the rule gives ${wantKeys.length}: ${cellsNamed(wantKeys)})` };
  }
  return null;
}

export function lateCellSteps(bake, byRule) {
  let late = 0;
  for (let step = 0; step < byRule.length; step++) {
    const gotKeys = keysOfActive(bake.steps[step]?.active ?? []) ?? [];
    late += byRule[step].filter((entry) => !gotKeys.includes(cellKey(entry.cell))).length;
  }
  return late;
}

export function putInEvidenceStore(evidence, bytes) {
  const hash = sha256(bytes);
  mkdirSync(join(evidence, hash.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, hash.slice(0, 2), hash.slice(2)), bytes);
  return hash;
}

const SESSION = 'sess-3969';
const documentId = (n) => `01JB3969D${String(n).padStart(17, '0')}`;
export function showAnswers(evidence, documents) {
  const docs = Object.fromEntries(documents.map((_, n) => [documentId(n), { panel: 'main' }]));
  const scenario = {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-3969', name: 'Claude Code: world cells', process: { pid: 4969, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4969, ppid: 1, start: 1000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } },
    docs,
    calls: documents.map((document, n) => ({ call: 'deep_show', session: SESSION, doc: documentId(n), document, include: ['issues'] })),
  };
  const ran = answersOf(suppliedOrBuiltBinary('deep-show'), ['run'], [scenario], 'deep-show run');
  const answer = ran.replies[0];
  if (ran.status !== 0 || ran.replies.length !== 1 || !isObject(answer) || answer.ok !== true || list(answer.replies).length !== documents.length) {
    throw blocked(`deep-show run didn't take this suite's scenario of ${documents.length} documents: it exited ${ran.status ?? ran.signal} and answered ${brief(answer ?? null, 900)} ${ran.stderr}`);
  }
  return answer.replies;
}

export const errorsOf = (reply) => list(reply?.issues).filter((issue) => isObject(issue) && issue.severity === 'error');
export const noticesOf = (reply) => [...list(reply?.notices), ...list(reply?.issues).filter((issue) => isObject(issue) && issue.severity === 'notice')];
export const namesItem = (issue, id) => list(issue?.ids).includes(id);
