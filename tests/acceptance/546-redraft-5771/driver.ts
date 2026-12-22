import { spawnSync } from 'node:child_process';
import { accessSync, constants, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLASS, ITEM, figureOf, isObject, searchInShares, type Json, type JsonObject } from './programs.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const RECORDING = join(HERE, 'recorded.json');
export const CRITERION = '#546.73b1f110';
export const WEB_PASSES_FROM_FUEL = 'budget_web_passes_from_fuel';
export const STEPS = 6;
const HEAVY_SHARE = 3;
const LIGHT_SHARE = 8;
const HUNG_PROCESS_MS = 4 * 60_000;
export const HUNG_TEST_MS = 15 * 60_000;

export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const brief = (v: unknown, n = 900): string => (JSON.stringify(v) ?? String(v)).slice(0, n);

function binary(name: 'deep-logic' | 'deep-show'): string {
  const supplied = process.env['DEEP_BIN_DIR'];
  const path = supplied === undefined ? join(REPO, 'target', 'debug', name) : join(resolve(supplied), name);
  try { accessSync(path, constants.X_OK); } catch {
    blocked(`${name} isn't built in ${supplied === undefined ? 'target/debug' : 'DEEP_BIN_DIR'} and this suite builds nothing; run: cargo build --locked --bin deep-logic --bin deep-show`);
  }
  return path;
}

function repliesOf(bin: string, args: string[], lines: JsonObject[], what: string): JsonObject[] {
  const ran = spawnSync(bin, args, { cwd: REPO, input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: HUNG_PROCESS_MS, killSignal: 'SIGKILL' });
  if (ran.error) throw Error(`${what} didn't run to its end: ${ran.error.message}`);
  if (ran.status !== 0) throw Error(`${what} exited ${String(ran.status ?? ran.signal)}: ${ran.stdout.slice(0, 600)} ${ran.stderr.slice(-1200)}`);
  const replies = ran.stdout.split('\n').filter((l) => l !== '').map((l): Json => { try { return JSON.parse(l) as Json; } catch { return l; } });
  if (replies.length !== lines.length) throw Error(`${what} answered ${replies.length} of ${lines.length} lines: ${ran.stdout.slice(0, 600)}`);
  return replies.map((r, i) => {
    if (!isObject(r)) throw Error(`${what}: reply ${i} is no JSON object: ${brief(r)}`);
    return r;
  });
}

export function logicReplies(calls: JsonObject[], planted?: string): JsonObject[] {
  const args = planted === undefined ? [] : ['--planted', planted];
  return repliesOf(binary('deep-logic'), args, calls, ['deep-logic', ...args].join(' '));
}

export interface Ceilings { hz: number; app: number; web: number }

export function figureCeilingsWithRoomBetween(): Ceilings {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-546-redraft-5771-'));
  let out: JsonObject;
  try {
    [out] = repliesOf(binary('deep-show'), ['run'], [{ evidence, calls: [{ call: 'deep_kinds', op: 'step_ceilings' }] }], 'deep-show run') as [JsonObject];
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
  const reply = Array.isArray(out['replies']) && isObject(out['replies'][0]) ? out['replies'][0] : {};
  const table = reply['step_ceilings'];
  if (!isObject(table)) throw Error(`deep_kinds step_ceilings published no table: ${brief(out)}`);
  const rows: Ceilings[] = [];
  for (const [rate, classes] of Object.entries(table)) {
    const row = isObject(classes) ? classes[CLASS] : undefined;
    const app = isObject(row) ? row['app'] : undefined;
    const web = isObject(row) ? row['web'] : undefined;
    if (typeof app !== 'number' || typeof web !== 'number' || !Number.isSafeInteger(app) || !Number.isSafeInteger(web)) {
      throw Error(`deep_kinds step_ceilings holds no whole app and web ceiling for the ${CLASS} class at ${rate} Hz: ${brief(classes)}`);
    }
    rows.push({ hz: Number(rate), app, web });
  }
  const roomy = rows.filter((r) => r.web < r.app).sort((a, b) => a.hz - b.hz)[0];
  if (roomy === undefined) throw Error(`at no published rate is the ${CLASS} class's web ceiling below its app ceiling, so no step lies between them: ${brief(rows)}`);
  return roomy;
}

export function platform(): { os: string; arch: string } {
  const [about] = logicReplies([{ call: 'about' }]);
  return { os: String(about!['os']), arch: String(about!['arch']) };
}

export const sharesWith = (heavy: number): number[] => Array.from({ length: STEPS }, (_, i) => (i === HEAVY_SHARE ? heavy : LIGHT_SHARE));
export const pieceOf = (shares: readonly number[], hz: number): JsonObject => figureOf(searchInShares(shares), hz);
const bakeCall = (piece: JsonObject): JsonObject => ({ call: 'bake', piece, track: [], steps: STEPS });
export const budgetCall = (piece: JsonObject, on: string[]): JsonObject => ({ call: 'budget', piece, track: [], steps: STEPS, fuel_share: 1, on });

export type FuelByStep = Record<string, number>;

function fuelByStep(bake: JsonObject, what: string): FuelByStep {
  if (bake['ok'] !== true) throw Error(`${what} didn't bake: ${brief(bake)}`);
  if (Array.isArray(bake['traps']) && bake['traps'].length > 0) throw Error(`${what} trapped: ${brief(bake['traps'])}`);
  const out: FuelByStep = {};
  for (const row of Array.isArray(bake['steps']) ? bake['steps'] : []) {
    const items = isObject(row) ? row['items'] : undefined;
    const item = isObject(items) ? items[ITEM] : undefined;
    const fuel = isObject(item) ? item['fuel'] : undefined;
    if (!isObject(row) || typeof row['step'] !== 'number' || typeof fuel !== 'number') throw Error(`${what}: a step record names no step or no fuel for ${ITEM}: ${brief(row)}`);
    out[String(row['step'])] = fuel;
  }
  if (Object.keys(out).length !== STEPS) throw Error(`${what} recorded ${Object.keys(out).length} steps of ${STEPS}: ${brief(bake['steps'])}`);
  return out;
}

export function bakedFuels(pieces: JsonObject[]): FuelByStep[] {
  return logicReplies(pieces.map(bakeCall)).map((reply, i) => fuelByStep(reply, `the bake of piece ${i + 1}`));
}

export interface Busiest { step: number; fuel: number }
export function busiest(fuel: FuelByStep): Busiest {
  return Object.entries(fuel).map(([step, f]) => ({ step: Number(step), fuel: f })).reduce((a, b) => (b.fuel > a.fuel ? b : a));
}

export function heaviestShareWithin(target: number, hz: number): number {
  const probes = [1000, 2000] as const;
  const [low, high] = bakedFuels(probes.map((n) => pieceOf(sharesWith(n), hz))).map(busiest) as [Busiest, Busiest];
  const each = (high.fuel - low.fuel) / (probes[1] - probes[0]);
  const rest = low.fuel - each * probes[0];
  if (!Number.isSafeInteger(each) || each <= 0 || rest < 0) throw Error(`the search's fuel doesn't grow by a whole number a round: ${low.fuel} at ${probes[0]} rounds, ${high.fuel} at ${probes[1]}`);
  return Math.floor((target - rest) / each);
}

export interface Failure { rule: Json; item: Json; step: Json; host: Json; ceiling: Json; fuel: Json }
export interface Verdict { verdict: string; failures: Failure[]; blocked: JsonObject[]; raw: JsonObject }
export function verdictOf(reply: JsonObject, what: string): Verdict {
  if (reply['ok'] !== true || reply['kind'] !== 'logic.budget') throw Error(`${what} isn't a logic.budget reading: ${brief(reply)}`);
  const failures = (Array.isArray(reply['failures']) ? reply['failures'] : []).filter(isObject).map((f): Failure => ({
    rule: f['rule'] ?? null, item: f['item'] ?? null, step: f['step'] ?? null, host: f['host'] ?? null, ceiling: f['ceiling'] ?? null, fuel: f['fuel'] ?? null,
  }));
  return { verdict: String(reply['verdict']), failures, blocked: (Array.isArray(reply['blocked']) ? reply['blocked'] : []).filter(isObject), raw: reply };
}

export function budgetVerdicts(piece: JsonObject, hostLists: string[][], planted?: string): Verdict[] {
  return logicReplies(hostLists.map((on) => budgetCall(piece, on)), planted)
    .map((reply, i) => verdictOf(reply, `logic.budget on [${hostLists[i]!.join(', ')}]${planted === undefined ? '' : ` under --planted ${planted}`}`));
}

export function stepBetweenProblems(app: Verdict, both: Verdict, heavy: Busiest, ceilings: Ceilings): string[] {
  const out: string[] = [];
  if (app.verdict !== 'PASS' || app.failures.length > 0) out.push(`on [app] the step of ${heavy.fuel} fuel, within the app ceiling of ${ceilings.app}, reads ${app.verdict} with ${app.failures.length} failures, not PASS: ${brief(app.failures)}`);
  if (both.verdict !== 'FAIL') out.push(`on [app, web] the step of ${heavy.fuel} fuel, past the web ceiling of ${ceilings.web}, reads ${both.verdict}, not FAIL`);
  const onApp = both.failures.filter((f) => f.host !== 'web');
  if (onApp.length > 0) out.push(`on [app, web] a failure names a host other than web, and the step passes on the app: ${brief(onApp)}`);
  const onWeb = both.failures.filter((f) => f.host === 'web');
  if (onWeb.length !== 1) out.push(`on [app, web] ${onWeb.length} failures name the host web, not the one step past its ceiling: ${brief(both.failures)}`);
  for (const f of onWeb) {
    if (f.item !== ITEM || f.step !== heavy.step) out.push(`the web failure names item ${brief(f.item)} step ${brief(f.step)}, not ${ITEM} step ${heavy.step}, the one the bake spent ${heavy.fuel} fuel on`);
    if (f.ceiling !== ceilings.web) out.push(`the web failure names the ceiling ${brief(f.ceiling)}, not the ${CLASS} class's web ceiling at ${ceilings.hz} Hz, ${ceilings.web}`);
    if (f.fuel !== heavy.fuel) out.push(`the web failure judges ${brief(f.fuel)} fuel, not the bake's ${heavy.fuel}`);
  }
  return out;
}

export function fittingPieceProblems(app: Verdict, both: Verdict): string[] {
  const out: string[] = [];
  if (app.verdict !== 'PASS') out.push(`on [app] the piece whose steps all fit reads ${app.verdict}, not PASS: ${brief(app.failures)}`);
  if (both.failures.length > 0) out.push(`on [app, web] the piece whose steps all fit both ceilings has failures: ${brief(both.failures)}`);
  if (both.verdict !== 'BLOCKED') out.push(`on [app, web] the piece whose steps all fit both ceilings reads ${both.verdict} on the host web, not BLOCKED until the player's timed run`);
  const asks = both.blocked.filter((b) => b['host'] === 'web' && typeof b['ask'] === 'string' && b['ask'] !== '');
  if (asks.length !== 1 || both.blocked.length !== 1) out.push(`on [app, web] the reading holds ${both.blocked.length} blocked rows, ${asks.length} of them an ask naming the host web, not one: ${brief(both.blocked)}`);
  return out;
}
