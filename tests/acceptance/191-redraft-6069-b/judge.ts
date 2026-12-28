import { CELLS, G, HELD, OPTIONAL, OWN, heldOf, type Held } from './worlds.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const BACKEND = 'rapier3d';
export const PIN = '0.36.1';
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 600) ?? 'undefined';
const finite = (v: JsonValue | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

export interface Fixture { name: string; world: JsonObject; answer: number; tolerance: [string, number]; measure: string }
export interface Row { fixture: string; result: string; backend: string; measured: number | null; answer: number | null; tolerance: JsonValue; measure: JsonValue; what: string }

function fixturesOf(reply: JsonObject, failures: string[]): Fixture[] {
  if (reply['ok'] !== true || !Array.isArray(reply['fixtures'])) {
    failures.push(`behavior_fixtures doesn't answer the kit's fixtures: ${show(reply)}`);
    return [];
  }
  const out: Fixture[] = [];
  for (const [i, f] of reply['fixtures'].entries()) {
    if (!isObject(f) || typeof f['name'] !== 'string' || !isObject(f['world']) || !finite(f['answer']) || !isObject(f['tolerance'])) {
      failures.push(`behavior_fixtures: fixture ${i} isn't {name, world, answer, tolerance}: ${show(f)}`);
      continue;
    }
    const t = Object.entries(f['tolerance']);
    if (t.length !== 1 || !finite(t[0]![1])) {
      failures.push(`${f['name']}: its tolerance isn't one unit and one number: ${show(f['tolerance'])}`);
      continue;
    }
    out.push({ name: f['name'], world: f['world'], answer: f['answer'], tolerance: [t[0]![0], t[0]![1]], measure: String(f['measure']) });
  }
  return out;
}

const vec3 = (v: JsonValue | undefined): number[] | null =>
  (Array.isArray(v) && v.length === 3 && v.every(finite) ? (v as number[]) : null);

function gravityFailure(f: Fixture, h: Held): string {
  const raw = f.world['gravity'];
  const g = raw === undefined ? [0, -G, 0] : vec3(raw);
  if (!g) return `gravity ${show(raw)} isn't a vector`;
  const size = Math.hypot(...g);
  const down = Math.abs(g[0]!) <= 1e-12 && Math.abs(g[1]! + G) <= 1e-12 && Math.abs(g[2]!) <= 1e-12;
  if (h.gravity === 'down') return down ? '' : `gravity ${show(g)}, where its issue sets [0, -${G}, 0]`;
  if (h.gravity === 'size') return Math.abs(size - G) <= 1e-9 ? '' : `gravity ${show(g)} of size ${size}, where its issue sets ${G} m/s²`;
  if (size === 0) return '';
  const bodies = isObject(f.world['bodies']) ? Object.values(f.world['bodies']).filter(isObject) : [];
  const dynamic = bodies.filter((b) => b['kind'] === 'dynamic');
  const soft = isObject(f.world['soft']) && Object.keys(f.world['soft']).length > 0;
  const scaledOff = down && !soft && dynamic.length > 0 && dynamic.every((b) => b['gravity_scale'] === 0);
  return scaledOff ? '' : `gravity ${show(g)} pulls its bodies, where its issue sets none on them (no gravity, or gravity_scale 0)`;
}

export function worldFailures(fixtures: Fixture[]): string[] {
  const out: string[] = [];
  for (const f of fixtures) {
    const h = heldOf(f.name);
    if (!h) {
      out.push(`${f.name}: no issue this suite reads adds it, so no world holds it (README: The worlds held)`);
      continue;
    }
    const at = `${f.name} (#${h.issue}; ${h.says})`;
    const g = gravityFailure(f, h);
    if (g) out.push(`${at}: ${g}`);
    const rate = f.world['step_rate'] ?? 120;
    if (rate !== h.rate) out.push(`${at}: step_rate ${show(rate)}, where its issue sets ${h.rate} Hz`);
    const substeps = f.world['substeps'] ?? 4;
    if (h.substeps !== null && substeps !== h.substeps) out.push(`${at}: substeps ${show(substeps)}, where its issue sets ${h.substeps}`);
  }
  const names = new Set(fixtures.map((f) => f.name));
  for (const h of HELD) for (const n of h.names) if (!names.has(n) && !OPTIONAL.has(n)) out.push(`${n}: #${h.issue} adds it to the kit, and the kit holds no fixture of that name`);
  const seen = new Map<string, number>();
  for (const f of fixtures) seen.set(f.name, (seen.get(f.name) ?? 0) + 1);
  for (const [n, k] of seen) if (k > 1) out.push(`${n}: the kit holds ${k} fixtures of that name`);
  return out;
}

const NEVER_PAST = new Set(['hinge_limit', 'slider_limit', 'articulated/hinge_limit', 'sleep', 'small_edge']);
const PAST = new Set(['box_slope_33']);
const KIT_ANSWERS = new Set(['tear']);

function room(tolerance: [string, number], answer: number, measure: string, rate: number): number {
  const [unit, x] = tolerance;
  if (unit === 'relative') return x * Math.abs(answer);
  if (unit === 'steps') return measure.endsWith(', s') ? x / rate : x;
  return x;
}

function withinFailure(f: Fixture, measured: number, answer: number): string {
  const rate = Number(f.world['step_rate'] ?? 120);
  const r = room(f.tolerance, answer, f.measure, rate);
  const slack = 1e-9 * Math.max(1, Math.abs(answer));
  const told = `${f.tolerance[1]} ${f.tolerance[0]}`;
  if (NEVER_PAST.has(f.name)) return measured <= answer + r + slack ? '' : `it read ${measured}, past ${answer} + ${told}`;
  if (PAST.has(f.name)) return measured > answer + r ? '' : `it read ${measured}, not past ${answer} + ${told}`;
  return Math.abs(measured - answer) <= r + slack ? '' : `it read ${measured}, not ${answer} within ${told}`;
}

function rowOf(v: JsonValue): Row | null {
  if (!isObject(v) || typeof v['fixture'] !== 'string') return null;
  return {
    fixture: v['fixture'], result: String(v['result']), backend: String(v['backend']),
    measured: finite(v['measured']) ? v['measured'] : null, answer: finite(v['answer']) ? v['answer'] : null,
    tolerance: v['tolerance'] ?? null, measure: v['measure'] ?? null, what: String(v['what'] ?? ''),
  };
}

export function reportFailures(fixtures: Fixture[], report: JsonObject, target: string, rows: Row[]): string[] {
  const out: string[] = [];
  if (report['ok'] !== true) out.push(`behavior_kit doesn't answer ok: ${show(report)}`);
  if (report['backend'] !== BACKEND) out.push(`the kit's report names backend ${show(report['backend'])}, not ${BACKEND}`);
  if (report['admitted'] !== true) out.push(`the kit's report doesn't admit ${BACKEND}: ${show(report['refused'])}`);
  if (report['verdict'] !== 'pass') out.push(`the kit's report reads ${show(report['verdict'])}, not pass`);
  if (report['target'] !== target) out.push(`the kit's report names target ${show(report['target'])}, not ${target}`);
  const results = Array.isArray(report['results']) ? report['results'] : [];
  if (results.length !== fixtures.length) out.push(`the kit's report holds ${results.length} rows for its ${fixtures.length} fixtures`);
  for (const v of results) {
    const r = rowOf(v);
    if (r) rows.push(r);
    else out.push(`a row of the kit's report names no fixture: ${show(v)}`);
  }
  for (const f of fixtures) {
    const mine = rows.filter((r) => r.fixture === f.name);
    if (mine.length !== 1) {
      out.push(`${f.name}: the kit's report holds ${mine.length} rows for it, not one`);
      continue;
    }
    const r = mine[0]!;
    const at = `${f.name} on ${target}`;
    if (r.result !== 'pass') out.push(`${at}: reads ${r.result}, not pass: ${r.what}`);
    if (r.backend !== BACKEND) out.push(`${at}: the row names backend ${r.backend}, not ${BACKEND}`);
    if (r.measured === null) out.push(`${at}: the row lists no measured value: ${r.what}`);
    if (r.answer === null) out.push(`${at}: the row lists no answer: ${r.what}`);
    if (r.answer !== null && !KIT_ANSWERS.has(f.name) && r.answer !== f.answer) out.push(`${at}: the row's answer ${r.answer} isn't the interface's ${f.answer}`);
    if (JSON.stringify(r.tolerance) !== JSON.stringify({ [f.tolerance[0]]: f.tolerance[1] })) out.push(`${at}: the row's tolerance ${show(r.tolerance)} isn't the interface's {"${f.tolerance[0]}": ${f.tolerance[1]}}`);
    if (r.measure !== f.measure) out.push(`${at}: the row's measure ${show(r.measure)} isn't the fixture's ${JSON.stringify(f.measure)}`);
    if (r.measured !== null && r.answer !== null) {
      const w = withinFailure(f, r.measured, r.answer);
      if (w) out.push(`${at}: ${w}`);
    }
  }
  return out;
}

interface Own { answer: number; digits: number; tolerance: [string, number]; bound?: number }
const own = (answer: number, digits: number, unit: string, x: number, bound?: number): Own =>
  ({ answer, digits, tolerance: [unit, x], ...(bound === undefined ? {} : { bound }) });
const OWN_ANSWERS: Record<string, Own> = {
  free_fall: own(4.905, 3, 'relative', 0.01),
  projectile_range: own(10.19, 2, 'relative', 0.01),
  pendulum_period: own(2.01, 3, 'relative', 0.01),
  bounce_max: own(0.81, 2, 'relative', 0.03),
  bounce_min: own(0.25, 2, 'relative', 0.03),
  bounce_average: own(0.49, 2, 'relative', 0.03),
  bounce_geometric: own(0.45, 2, 'relative', 0.03),
  bounce_multiply: own(0.2025, 4, 'relative', 0.03),
  slide_geometric: own(3.186, 3, 'relative', 0.03),
  slide_average: own(2.548, 3, 'relative', 0.03),
  slide_min: own(6.371, 3, 'relative', 0.03),
  slide_max: own(1.593, 3, 'relative', 0.03),
  slide_multiply: own(7.964, 3, 'relative', 0.03),
  slope_hold: own(0, 3, 'm', 0.001),
  slope_slide: own(1.314, 3, 'relative', 0.03),
  hinge_limit: own(30, 3, 'deg', 0.5, 30.5),
  slider_limit: own(0.5, 3, 'm', 0.005, 0.505),
  hinge_motor: own(90, 3, 'relative', 0.01),
  first_contact_time: own(0.4515, 4, 'steps', 1),
  first_contact_speed: own(4.429, 3, 'relative', 0.02),
  sensor_entry: own(0.3193, 4, 'steps', 1),
  sleep_off: own(0, 9, 'relative', 0),
  queries: own(0, 9, 'relative', 0),
  ccd_wall: own(0.04975, 5, 'steps', 1),
};

export function ownFailures(fixtures: Fixture[]): string[] {
  const out: string[] = [];
  const byName = new Map(fixtures.map((f) => [f.name, f]));
  const hold = (name: string, o: Own): void => {
    const f = byName.get(name);
    if (!f) return;
    if (Math.abs(f.answer - o.answer) > 0.5 * 10 ** -o.digits + 1e-12) out.push(`${name}: the kit's answer is ${f.answer}, where #191 gives ${o.answer}`);
    if (o.bound !== undefined) {
      const reach = f.answer + room(f.tolerance, f.answer, f.measure, Number(f.world['step_rate'] ?? 120));
      if (Math.abs(reach - o.bound) > 1e-9) out.push(`${name}: the kit's answer and tolerance bound it at ${reach}, where #191 says never past ${o.bound}`);
    } else if (f.tolerance[0] !== o.tolerance[0] || Math.abs(f.tolerance[1] - o.tolerance[1]) > 1e-12) {
      out.push(`${name}: the kit's tolerance is ${f.tolerance[1]} ${f.tolerance[0]}, where #191 gives ${o.tolerance[1]} ${o.tolerance[0]}`);
    }
  };
  for (const [name, o] of Object.entries(OWN_ANSWERS)) hold(name, o);
  const sleep = byName.get('sleep');
  if (sleep) {
    const solver = isObject(sleep.world['solver']) ? sleep.world['solver'] : {};
    const time = isObject(solver['sleep']) ? solver['sleep']['time'] : undefined;
    const rate = Number(sleep.world['step_rate'] ?? 120);
    if (!finite(time)) out.push(`sleep: its world writes no solver.sleep.time to hold the answer to`);
    else hold('sleep', own(time * rate, 9, 'steps', 2, time * rate + 2));
  }
  for (const cell of CELLS) {
    const crosser = cell.split('/')[2]!;
    const o = crosser === 'placed' ? own(300, 9, 'steps', 0) : crosser === 'inside' ? own(1, 9, 'steps', 0) : own(75, 9, 'steps', 1);
    hold(cell, o);
  }
  for (const name of OWN) if (!byName.has(name)) out.push(`${name}: #191's own fixture is missing from the kit`);
  return out;
}

export interface Judged { failures: string[]; rows: Row[] }

export function judge(replies: JsonObject[], target: string): Judged {
  const failures: string[] = [];
  const [runtime, backend, fixturesReply, report] = replies;
  const pinned = isObject(runtime?.['backend']) ? runtime['backend'] : {};
  if (runtime?.['ok'] !== true || pinned['name'] !== BACKEND || pinned['version'] !== PIN) failures.push(`runtime doesn't name ${BACKEND} ${PIN} as the build's backend: ${show(runtime)}`);
  if (backend?.['backend'] !== BACKEND || backend['reference'] !== true) failures.push(`backend doesn't name ${BACKEND} as the reference: ${show(backend)}`);
  const fixtures = fixturesOf(fixturesReply ?? {}, failures);
  failures.push(...worldFailures(fixtures), ...ownFailures(fixtures));
  const rows: Row[] = [];
  failures.push(...reportFailures(fixtures, report ?? {}, target, rows));
  return { failures, rows };
}

export function listed(rows: Row[], target: string): string {
  return rows.map((r) => `${target}: ${r.fixture}: ${r.result}, measured ${String(r.measured)} beside answer ${String(r.answer)} within ${show(r.tolerance)}`).join('\n');
}
