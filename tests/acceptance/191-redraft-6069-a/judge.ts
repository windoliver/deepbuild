import { finite, isObject, show, type JsonObject, type JsonValue, type KitRun } from './helpers.ts';

export const BACKEND = 'rapier3d';
export const PIN = /^=?0\.36\.1$/;
const G = 9.81;
const STEP = 1 / 120;
const UNITS = ['relative', 'm', 'deg', 'steps'] as const;

const near = (got: number, want: number, room: number): boolean => Math.abs(got - want) <= room * (1 + 1e-9) + 1e-12;

function toleranceOf(t: JsonValue | undefined): { unit: string; size: number } | undefined {
  if (!isObject(t)) return undefined;
  const keys = Object.keys(t);
  const unit = keys[0];
  if (keys.length !== 1 || unit === undefined || !(UNITS as readonly string[]).includes(unit)) return undefined;
  const size = t[unit];
  return finite(size) && size >= 0 ? { unit, size } : undefined;
}

export function rapierFailures(run: KitRun, target: string): string[] {
  const out: string[] = [];
  const pinned = isObject(run.runtime['backend']) ? run.runtime['backend'] : {};
  if (run.runtime['ok'] !== true || pinned['name'] !== BACKEND || typeof pinned['version'] !== 'string' || !PIN.test(pinned['version'])) {
    out.push(`the build's backend is not Rapier 0.36.1: runtime answered ${show(run.runtime)}`);
  }
  if (run.backend['ok'] !== true || run.backend['backend'] !== BACKEND || run.backend['reference'] !== true) {
    out.push(`the kit's backend is not the reference ${BACKEND}: backend answered ${show(run.backend)}`);
  }
  const r = run.report;
  if (r['ok'] !== true) out.push(`behavior_kit did not answer ok: ${show(r)}`);
  if (r['backend'] !== BACKEND) out.push(`the kit's report names backend ${show(r['backend'])}, not ${BACKEND}`);
  if (r['target'] !== target) out.push(`the kit's report ran on target ${show(r['target'])}, not ${target}`);
  if (r['admitted'] !== true) out.push(`the kit's report does not admit ${BACKEND}: ${show(r['refused'])}`);
  if (r['verdict'] !== 'pass') out.push(`the kit's report reads verdict ${show(r['verdict'])}, not pass`);
  return out;
}

export function rowFailures(run: KitRun): { failures: string[]; rows: Map<string, JsonObject> } {
  const out: string[] = [];
  const rows = new Map<string, JsonObject>();
  const results = run.report['results'];
  const list = Array.isArray(results) ? results : [];
  if (!Array.isArray(results)) out.push(`the kit's report holds no results list: ${show(run.report)}`);
  const held = new Map<string, JsonObject>();
  for (const f of run.fixtures) {
    const name = f['name'];
    if (typeof name !== 'string') out.push(`a fixture has no name: ${show(f)}`);
    else if (held.has(name)) out.push(`the kit holds fixture ${name} twice`);
    else held.set(name, f);
  }
  for (const row of list) {
    if (!isObject(row) || typeof row['fixture'] !== 'string') {
      out.push(`a row of the kit's report names no fixture: ${show(row)}`);
      continue;
    }
    const name = row['fixture'];
    if (rows.has(name)) out.push(`the kit's report lists ${name} twice`);
    if (!held.has(name)) out.push(`the kit's report lists ${name}, which the kit's fixtures do not hold`);
    rows.set(name, row);
  }
  for (const [name, f] of held) {
    const row = rows.get(name);
    if (!row) {
      out.push(`${name}: the kit's report has no row for it`);
      continue;
    }
    const why: string[] = [];
    if (row['backend'] !== BACKEND) why.push(`its row names backend ${show(row['backend'])}`);
    if (row['result'] !== 'pass') why.push(`it reads ${show(row['result'])}, not pass: ${show(row['what'])}`);
    if (!finite(row['measured'])) why.push(`its row lists no measured value: measured ${show(row['measured'])}`);
    if (!finite(row['answer'])) why.push(`its row lists no answer: answer ${show(row['answer'])}`);
    const tolerance = toleranceOf(row['tolerance']);
    if (!tolerance) why.push(`its row's tolerance is ${show(row['tolerance'])}`);
    else if (show(row['tolerance']) !== show(f['tolerance'])) why.push(`its row's tolerance ${show(row['tolerance'])} is not the fixture's ${show(f['tolerance'])}`);
    if (why.length > 0) out.push(`${name}: ${why.join('; ')}`);
  }
  return { failures: out, rows };
}

interface Own {
  name: string;
  check: (measured: number, answer: number) => string;
}

const within = (name: string, want: number, room: number, what: string): Own => ({
  name,
  check: (m) => (near(m, want, room) ? '' : `measured ${m}, not ${want} within ${what}`),
});
const atMost = (name: string, bound: number, what: string): Own => ({
  name,
  check: (m) => (m <= bound + 1e-12 ? '' : `measured ${m}, past ${bound} ${what}`),
});
const answerIs = (name: string, want: number, printed: number, share: number): Own => ({
  name,
  check: (m, a) => {
    const why: string[] = [];
    if (!near(a, want, printed)) why.push(`its answer is ${a}, not ${want}`);
    if (!near(m, want, share * want + printed)) why.push(`measured ${m}, not ${want} within ${share * 100}%`);
    return why.join('; ');
  },
});

const fall = (h: number): number => Math.sqrt((2 * h) / G);

export const OWN: Own[] = [
  answerIs('free_fall', 4.905, 0.0005, 0.01),
  answerIs('projectile_range', 10.19, 0.005, 0.01),
  answerIs('pendulum_period', 2.010, 0.0005, 0.01),
  answerIs('bounce_max', 0.81, 0.005, 0.03),
  answerIs('bounce_min', 0.25, 0.005, 0.03),
  answerIs('bounce_average', 0.49, 0.005, 0.03),
  answerIs('bounce_geometric', 0.45, 0.005, 0.03),
  answerIs('bounce_multiply', 0.2025, 0.00005, 0.03),
  answerIs('slide_geometric', 3.186, 0.0005, 0.03),
  answerIs('slide_average', 2.548, 0.0005, 0.03),
  answerIs('slide_min', 6.371, 0.0005, 0.03),
  answerIs('slide_max', 1.593, 0.0005, 0.03),
  answerIs('slide_multiply', 7.964, 0.0005, 0.03),
  within('slope_hold', 0, 0.001, '1 mm over 2 s'),
  answerIs('slope_slide', 1.314, 0.0005, 0.03),
  atMost('hinge_limit', 30.5, '° (a hinge limited to ±30°)'),
  atMost('slider_limit', 0.505, 'm (a slider limited to 0.5 m)'),
  within('hinge_motor', 90, 0.9, '1% (90°/s)'),
  within('first_contact_time', fall(1), STEP + 0.00005, 'one step (0.4515 s)'),
  within('first_contact_speed', Math.sqrt(2 * G), 0.02 * Math.sqrt(2 * G) + 0.0005, '2% (4.429 m/s)'),
  within('sensor_entry', fall(0.5), STEP + 0.00005, 'one step (0.3193 s)'),
  within('queries', 0, 0, 'none: every probe meets what a brute-force scan meets'),
  within('ccd_wall', (10 - 0.05) / 200, STEP, 'one step (0.04975 s, step 6)'),
  { name: 'sleep', check: () => '' },
  { name: 'sleep_off', check: () => '' },
  ...['static', 'kinematic', 'dynamic'].flatMap((s) => [
    within(`sensor/${s}/dynamic`, 75, 1, 'one step of step 75'),
    within(`sensor/${s}/kinematic`, 75, 1, 'one step of step 75'),
    within(`sensor/${s}/character`, 75, 1, 'one step of step 75'),
    within(`sensor/${s}/placed`, 300, 0, 'step 300 exactly'),
    within(`sensor/${s}/inside`, 1, 0, 'step 1 exactly'),
  ]),
];

export function ownFailures(rows: Map<string, JsonObject>): string[] {
  const out: string[] = [];
  for (const own of OWN) {
    const row = rows.get(own.name);
    if (!row) {
      out.push(`${own.name}: #191's fixture is not in the kit's report`);
      continue;
    }
    const m = row['measured'];
    const a = row['answer'];
    if (!finite(m) || !finite(a)) continue;
    const why = own.check(m, a);
    if (why !== '') out.push(`${own.name}: ${why}`);
  }
  return out;
}

export function report(failures: string[], what: string): string {
  return `${what}:\n  ${failures.slice(0, 60).join('\n  ')}${failures.length > 60 ? `\n  … and ${failures.length - 60} more` : ''}`;
}
