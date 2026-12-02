import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CELLS, PROP_CELL, PROP_ID, PROP_TO, WALKER, expectedRow } from './fixtures.mjs';
import { positionAfterStep } from './programs.mjs';
import { cellKey } from './rule.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');

export const CRITERION = { 1: '#3970.0b79a0e5', 2: '#3970.0ed01ec4', 3: '#3970.b2b97419', 4: '#3970.77751a64' };
export const PLANTED_KEEPS_COLLIDERS = 'cells_unload_keeps_colliders';
export const PLANTED_DISCARDS_PROPS = 'cells_unload_discards_props';
export const ROW_LISTS = ['colliders', 'probes', 'emitters', 'props'];

export const must = (ok, message) => assert.ok(ok, message);
const blocked = (text) => Error(`BLOCKED: ${text}; this is not a pass`);
const inconclusive = (text) => Error(`INCONCLUSIVE: ${text}; this is not a pass`);
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
export const brief = (v, n = 600) => (JSON.stringify(v) ?? String(v)).slice(0, n);
export function expectNoProblems(problems, what) {
  assert.deepEqual(problems.slice(0, 10), [], `${what}: ${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}\n  ${problems.slice(0, 10).join('\n  ')}\n`);
}

const suppliedByProofRun = process.env.DEEP_BIN_DIR;
const binDir = suppliedByProofRun === undefined ? join(REPO, 'target', 'debug') : resolve(suppliedByProofRun);
const HOMEBREW_RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
let built = false;
function deepLogicBinary() {
  const path = join(binDir, 'deep-logic');
  if (suppliedByProofRun === undefined && !built) {
    const lanesProfile = {
      ...process.env,
      CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0',
      CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0',
      ...(existsSync(HOMEBREW_RUSTUP_BIN) ? { PATH: `${HOMEBREW_RUSTUP_BIN}:${process.env.PATH ?? ''}` } : {}),
    };
    delete lanesProfile.CARGO_TARGET_DIR;
    const ran = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-logic'], { cwd: REPO, env: lanesProfile, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (ran.error || ran.status !== 0) throw blocked(`cargo build --locked --bin deep-logic failed: ${ran.error?.message ?? ran.stderr.slice(-3000)}`);
    built = true;
  }
  try {
    accessSync(path, constants.X_OK);
  } catch {
    throw blocked(`deep-logic is missing or not executable (${suppliedByProofRun === undefined ? 'target/debug' : 'DEEP_BIN_DIR'})`);
  }
  return path;
}

export async function withTemporaryFolder(use) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-3970-'));
  try {
    return await use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const ONE_PROGRAM_MS = 4 * 60_000;
export function bakeAnswer(call, tag, planted = []) {
  const name = ['deep-logic', ...planted.map((plant) => `--planted ${plant}`)].join(' ');
  const ran = spawnSync(deepLogicBinary(), planted.flatMap((plant) => ['--planted', plant]), {
    cwd: REPO, input: `${JSON.stringify(call)}\n`, encoding: 'utf8', maxBuffer: 2048 * 1024 * 1024, timeout: ONE_PROGRAM_MS, killSignal: 'SIGKILL',
  });
  const code = ran.error?.code;
  if (code === 'ETIMEDOUT') throw inconclusive(`${name} didn't end within ${ONE_PROGRAM_MS / 1000} s and was stopped by its PID`);
  if (ran.error && code !== 'EPIPE') throw blocked(`${name} couldn't start: ${ran.error.message}`);
  const replies = (ran.stdout ?? '').split('\n').filter((line) => line !== '').map((line) => {
    try { return JSON.parse(line); } catch { return { ok: false, code: 'bad_output', line: line.slice(0, 600) }; }
  });
  must(ran.status === 0 && replies.length === 1, `${tag}: ${name} answers the bake and exits 0; it exited ${ran.status ?? ran.signal} after ${replies.length} replies: ${brief(replies.at(-1) ?? null, 400)} ${(ran.stderr ?? '').slice(-1200)}`);
  const reply = replies[0];
  must(isObject(reply) && reply.ok === true, `${tag}: ${name} bakes a piece whose ${CELLS} item is a world.cells@1 over a cell disk of JSON cell documents (ok: true); it answered ${brief(reply)}`);
  assert.deepEqual(Array.isArray(reply.traps) ? reply.traps : [], [], `${tag}: no item traps: ${brief(reply.traps)}`);
  return reply;
}

export function readRows(reply, path, tag) {
  const records = Array.isArray(reply.steps) ? reply.steps : [];
  must(records.length === path.steps, `${tag}: the bake holds a record for each of its ${path.steps} steps; it holds ${records.length}`);
  const problems = [];
  const rows = records.map((record, step) => {
    const row = record?.items?.[CELLS];
    if (!isObject(row) || !Array.isArray(row.active) || !ROW_LISTS.every((list) => Array.isArray(row[list]))) {
      problems.push(`step ${step}: steps[${step}].items.${CELLS} is ${brief(row, 160)}, not {active, colliders, probes, emitters, props, deep_hash}`);
    }
    const [x, , z] = record?.arrays?.[`${WALKER}.pos`]?.[0] ?? [];
    const [wx, , wz] = positionAfterStep(path, step);
    if (x !== wx || z !== wz) problems.push(`step ${step}: ${WALKER}.pos is ${brief(record?.arrays?.[`${WALKER}.pos`])}, not the walker's (${wx}, ${wz})`);
    return row ?? null;
  });
  expectNoProblems(problems, `${tag}: every step's record holds the walker's position and the ${CELLS} item's resident row`);
  return rows;
}

const ofCell = (entries, cell) => (Array.isArray(entries) ? entries.filter((entry) => Array.isArray(entry?.cell) && cellKey(entry.cell) === cellKey(cell)) : []);

export function rowProblems(rows, sets, world, steps, propMovedAt) {
  const problems = [];
  for (const step of steps) {
    const want = expectedRow(sets[step], world, propMovedAt(step));
    const got = rows[step];
    for (const field of ['active', ...ROW_LISTS, 'deep_hash']) {
      if (JSON.stringify(got?.[field]) !== JSON.stringify(want[field])) {
        problems.push(`step ${step}: ${field} is ${brief(got?.[field], 260)} where the resident cells ${sets[step].map(cellKey).join(' ')} give ${brief(want[field], 260)}`);
        break;
      }
    }
  }
  return problems;
}

export function unloadedCellProblems(rows, cell, steps) {
  const problems = [];
  for (const step of steps) {
    const counts = Object.fromEntries(['active', ...ROW_LISTS].map((list) => [list, ofCell(rows[step]?.[list], cell).length]));
    const left = Object.entries(counts).filter(([, n]) => n !== 0);
    if (left.length) problems.push(`step ${step}: unloaded ${cellKey(cell)} still has ${left.map(([list, n]) => `${n} in ${list}`).join(', ')}`);
  }
  return problems;
}

export function propProblems(rows, steps) {
  const problems = [];
  for (const step of steps) {
    const prop = ofCell(rows[step]?.props, PROP_CELL).find((entry) => entry.id === PROP_ID);
    if (JSON.stringify(prop?.pos) !== JSON.stringify(PROP_TO)) problems.push(`step ${step}: ${PROP_ID} in ${cellKey(PROP_CELL)} is at ${brief(prop?.pos ?? 'nowhere')}, not the moved (${PROP_TO.join(', ')})`);
  }
  return problems;
}

export const stepsFrom = (from, to) => Array.from({ length: to - from }, (_, n) => from + n);
