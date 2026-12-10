// Test-side tools for the #4756 acceptance tests (README: The surface under test). They build and drive the physics
// module's runner `deep-physics` (JSON lines in, one reply per line), through the world document and the calls in
// fixtures/, and judge what it answers. Nothing here stands in for the physics module: every hash, row, count and key
// read here is the program's own; the expected values are the merge base's answers, recorded in fixtures/base-2d.json.

import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';
import { sha, PARTS, type Fixture, type Recorded } from './answers.ts';
import { CARGO_ENV, REPO, TARGET, TIMEOUT, arr, num, obj, show, type JsonObject, type JsonValue } from '../2009/helpers.ts';

export { TIMEOUT, show, type JsonObject, type JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
const MIB = 1024 * 1024;

/** Each criterion's ID (scripts/proof-change.mjs: the first eight hex digits of the SHA-256 of its text, trimmed, white space collapsed). */
export const CRITERIA = { 1: '#4756.44c3b87b', 2: '#4756.2e05ae8e' } as const;

export const COUNTING = 'test-count-calls';
/** Planted wrong programs, `deep-physics --planted <name>` (README: Planted twins). All are this job's invention. */
export type Planted = 'flat_hit_speed_after_solve' | 'flat_touching_never_cleared' | 'flat_lookup_per_step';

// ---------------------------------------------------------------------------------------------------
// Builds: `cargo build -p deep-physics-rapier --bin deep-physics [--features test-count-calls]`, once per file.

interface Built { bin: string; error: string }
const built = new Map<string, Built>();
const dirs: string[] = [];

function cargo(args: string[]): string {
  const run = (extra: string[]) => spawnSync('cargo', [...args, ...extra], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, env: { ...process.env, ...CARGO_ENV } });
  if (run([]).error?.message.includes('ENOENT')) throw Error('BLOCKED: cargo is not on this machine');
  // --locked first; a stale parent .cargo/config.toml makes it fail on some Macs, then the lock file is built over and put back.
  const lock = readFileSync(join(REPO, 'Cargo.lock'));
  let r = run(['--locked']);
  if (r.status !== 0 && /cannot update the lock file/.test(r.stderr)) {
    r = run(['--offline']);
    spawnSync('git', ['checkout', 'Cargo.lock'], { cwd: REPO });
    expect(readFileSync(join(REPO, 'Cargo.lock')).equals(lock), 'Cargo.lock is as it was').toBe(true);
  }
  if (r.status === 0) return '';
  return `cargo ${args.join(' ')} failed:\n${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Checking|Finished|Downloaded|Downloading|Updating|Locking/.test(l)).join('\n').slice(-3000)}`;
}

function build(feature: string | null): Built {
  const key = feature ?? 'plain';
  const known = built.get(key);
  if (known) return known;
  const dir = mkdtempSync(join(tmpdir(), 'deep-4756-bin-'));
  dirs.push(dir);
  const out = { bin: join(dir, 'deep-physics'), error: cargo(['build', '-p', 'deep-physics-rapier', '--bin', 'deep-physics', ...(feature ? ['--features', feature] : [])]) };
  if (out.error === '') copyFileSync(join(TARGET, 'debug', 'deep-physics'), out.bin);
  built.set(key, out);
  return out;
}
/** Builds each variant before a file's tests (the slow part); each test then reports its own build failure. */
export function prebuild(...features: Array<string | null>): void {
  beforeAll(() => { for (const f of features) build(f); }, TIMEOUT * features.length);
  afterAll(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); built.clear(); });
}
export function bin(feature: string | null): string {
  const b = build(feature);
  expect(b.error, `deep-physics builds${feature ? ` with --features ${feature}` : ''}`).toBe('');
  return b.bin;
}

/** Runs `calls` through one `deep-physics [--planted p]` process: exit 0, one JSON reply per call, in order. */
export function physics(binary: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = planted ? ['--planted', planted] : [];
  const what = `deep-physics ${args.join(' ')}`.trim();
  const run = spawnSync(binary, args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 4096 * MIB, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  expect(run.error?.message ?? '', `${what} ran`).toBe('');
  expect(run.status, `${what} exits 0 (stdout: ${(run.stdout ?? '').slice(0, 500)}; stderr: ${(run.stderr ?? '').slice(-800)})`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one reply per call`).toBe(calls.length);
  return lines.map((l, i) => obj(JSON.parse(l) as JsonValue, `${what}: reply ${i}`));
}

// ---------------------------------------------------------------------------------------------------
// The 2D world and its bake (README: The worlds).

export const readJson = (path: string): JsonValue => JSON.parse(readFileSync(join(HERE, path), 'utf8')) as JsonValue;
export const WORLD: JsonObject = obj(readJson('fixtures/world-2d.json'), 'fixtures/world-2d.json');
export const BODIES: string[] = Object.keys(obj(WORLD['bodies'], 'world bodies'));
/** The steps of the long bake: 4 s at 120 Hz. */
export const STEPS = 480;
/** The short bake of criterion 2, and the extra steps the long one runs past it. */
export const SHORT = 60;

/** `{"call": "bake", …}` of the world over `steps` steps, every body read, the checkpoints kept; no store, so it always runs. */
export const bake = (steps: number, extra: JsonObject = {}): JsonObject => ({ call: 'bake', world: WORLD, steps, read: BODIES, checkpoints: true, ...extra });

// ---------------------------------------------------------------------------------------------------
// Criterion 1: the bake's answers, as hashes of their canonical JSON (answers.ts, shared with record.mjs).

export { PARTS, answersOf, canonical, sha, type Fixture, type Recorded } from './answers.ts';

export const fixture = (): Fixture => readJson('fixtures/base-2d.json') as unknown as Fixture;
export const worldSha = (): string => sha(WORLD);

/** Everything in `got` that isn't the merge base's recorded answer: each part by name, and the first step hash that differs. */
export function parityFailures(got: Recorded, reply: JsonObject, want: Fixture): string[] {
  const out: string[] = [];
  const here = `${process.platform}-${process.arch}`;
  if (want.recorded_on !== here) return [`INCONCLUSIVE: fixtures/base-2d.json was recorded on ${want.recorded_on} (the bake key names the platform), this is ${here}`];
  if (want.world_sha256 !== worldSha()) return [`fixtures/base-2d.json was recorded for another world than fixtures/world-2d.json (${want.world_sha256} vs ${worldSha()})`];
  for (const name of PARTS) {
    const g = got.parts[name]!;
    const w = want.answers.parts[name];
    if (!w) { out.push(`fixtures/base-2d.json has no ${name}`); continue; }
    if (g.sha256 !== w.sha256) out.push(`${name} differs from the merge base's (${g.count} entries now, ${w.count} then; sha256 ${g.sha256.slice(0, 12)} vs ${w.sha256.slice(0, 12)})`);
  }
  if (out.some((l) => l.startsWith('step_hashes'))) {
    const first = arr(reply['step_hashes'], 'step_hashes');
    out.push(`step hashes: ${first.length} now, ${want.answers.parts['step_hashes']!.count} at the merge base`);
  }
  return out;
}

/** What the world must exercise for the comparison to mean anything: contacts begun and ended, hits with tags, rests and wakes, a cap. */
export function coverageFailures(a: Recorded): string[] {
  const out: string[] = [];
  for (const k of ['contact_begin', 'contact_end', 'hit', 'rest', 'wake', 'fault']) if (!(a.kinds[k]! > 0)) out.push(`the world's occurrence list has no ${k} row (kinds: ${show(a.kinds)})`);
  for (const t of ['stone', 'rubber']) if (!a.hit_tags.includes(t)) out.push(`no hit row carries the tag ${t} (tags: ${show(a.hit_tags)})`);
  return out;
}

// ---------------------------------------------------------------------------------------------------
// Criterion 2: `backend_calls` on the counting build (README: The surface under test).

export interface Tally { uses: number; step: number; build: number }
export function tallyOf(reply: JsonObject | undefined, what: string): Tally {
  expect(reply?.['ok'], `${what}: backend_calls answers ok: ${show(reply)}`).toBe(true);
  const calls = obj(reply!['calls'], `${what}: calls`);
  const n = (k: string): number => (calls[k] === undefined ? 0 : num(calls[k], `${what}: calls.${k}`));
  return { uses: n('uses'), step: n('step'), build: n('build') };
}

/** One counting process: the counts before any bake, after a bake of SHORT steps, and after one of STEPS steps. */
export function measure(binary: string, planted?: Planted): { before: Tally; short: Tally; long: Tally } {
  const calls: JsonObject[] = [
    { call: 'backend_calls' },
    bake(SHORT, { checkpoints: false }),
    { call: 'backend_calls' },
    bake(STEPS, { checkpoints: false }),
    { call: 'backend_calls' },
  ];
  const r = physics(binary, calls, planted);
  for (const i of [1, 3]) expect(r[i]!['ok'], `the bake ${i === 1 ? SHORT : STEPS} steps ran: ${show(r[i])}`).toBe(true);
  return { before: tallyOf(r[0], 'before'), short: tallyOf(r[2], 'after the short bake'), long: tallyOf(r[4], 'after the long bake') };
}

/**
 * Everything wrong with "the 2D step builds no all-collider lookup per step (`uses` counted at build only)": the lookup is
 * built with the world (a bake builds at least once), and the long bake, with `STEPS - SHORT` more steps, builds it as often as the short one.
 */
export function lookupFailures(m: ReturnType<typeof measure>): string[] {
  const out: string[] = [];
  const shortUses = m.short.uses - m.before.uses;
  const longUses = m.long.uses - m.short.uses;
  const extraSteps = (m.long.step - m.short.step) - (m.short.step - m.before.step);
  if (extraSteps !== STEPS - SHORT) out.push(`the steps counted don't differ by ${STEPS - SHORT} between the bakes (they differ by ${extraSteps}): the counting build isn't counting the 2D step, so nothing here is measured`);
  if (shortUses < 1) out.push(`calls.uses is ${shortUses} after a bake: the all-collider lookup is counted when the world is built, once at least, and wasn't`);
  if (longUses !== shortUses) out.push(`calls.uses grew by ${longUses} over the ${STEPS}-step bake and by ${shortUses} over the ${SHORT}-step one: ${longUses - shortUses} lookups built by the ${STEPS - SHORT} extra steps (per step, not at build)`);
  return out;
}
