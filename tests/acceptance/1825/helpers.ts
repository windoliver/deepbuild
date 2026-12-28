import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect, vi } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 3_600_000 }); // deadline: a first cargo build of deep-show takes many minutes on a loaded machine; this only turns a hang into a failure

export const CRITERIA = {
  junction: '#1825.afa76d2c',
  end: '#1825.8942284c',
  stair: '#1825.ad1e3fde',
  zone: '#1825.96b9f9d7',
  house: '#1825.dfdc92ff',
} as const;

export const PLANTED = {
  centreOnly: 'opening_junction_centre_only',
  risersDown: 'stair_risers_round_down',
} as const;

export const JUNCTION_CODE = 'opening.crosses-junction';
export const JUNCTION_FIX = 'set at between 4.21 and 4.85';
export const RISER_MAX = 0.18;
export const RISE = 2.8;
export const PLANTED_RISER = RISE / Math.floor(RISE / RISER_MAX);
export const GAP = 0.1;
export const NUMBER_TOL = 1e-4;
export const BUILD_OPERATOR = 'building.build';
export const BUILD_MODULE = 'building.';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const TARGET_DIR = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');

export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const brief = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const isNum = (v: JsonValue | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${brief(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${brief(v)}`).toBe(true);
  return v as JsonValue[];
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 30).join('\n  ')}`).toEqual([]);
}

const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];

export function useDeepShow(): () => string {
  let dir = '';
  let made = { path: '', error: 'not built' };
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1825-bin-'));
    const env = {
      ...process.env, PATH: `/opt/homebrew/opt/rustup/bin${delimiter}${process.env['PATH'] ?? ''}`,
      CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    };
    const r = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.error) { made = { path: '', error: `cargo could not run: ${r.error.message}` }; return; }
    if (r.status !== 0) {
      const lines = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l));
      made = { path: '', error: `cargo ${CARGO_ARGS.join(' ')} failed:\n${lines.join('\n').slice(-4000)}` };
      return;
    }
    const path = join(dir, 'deep-show');
    copyFileSync(join(TARGET_DIR, 'debug', 'deep-show'), path);
    made = { path, error: '' };
  }, 7_200_000); // deadline: the build hook's own bound, so a hung cargo fails the file rather than stalling the lane
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return (): string => {
    expect(made.error, `deep-show builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return made.path;
  };
}

export function useFolders(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-1825-')); made.push(d); return d; };
}

export const SESSION = 'sess-alpha';
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const docId = (n: number): string => ulid('01JB1825D', n);
export const claimId = (n: number): string => `claim:${ulid('01JB1825C', n)}`;
export const reqId = (n: number): string => `req:${ulid('01JB1825Q', n)}`;

export const RULES_CHECK: JsonObject = { kind: 'kind_rules' };
export const claimOf = (doc: string, req: string): JsonObject =>
  ({ session: SESSION, deliverables: [doc], requirements: [{ id: req, check: RULES_CHECK }] });

export function scenarioOf(evidence: string, docs: readonly string[], claims: JsonObject, calls: JsonObject[], planted?: string): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'The working agent: a house', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } },
    docs: Object.fromEntries(docs.map((d) => [d, { panel: 'main' }])),
    ...(Object.keys(claims).length ? { claims } : {}), ...(planted ? { planted } : {}), calls,
  };
}

export function run(bin: string, scenario: JsonObject): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' }); // deadline: bounds one deep-show run, so a hang fails the test
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (r.error && !timedOut) throw Error(`deep-show run: ${r.error.message}`);
  expect(timedOut, 'deep-show run finished within its bound').toBe(false);
  expect(r.status, `deep-show run exits 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-show run: one output line per input line').toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, 'deep-show run: the answer');
  const calls = arr(scenario['calls'], 'the calls').map((c) => (isObject(c) ? String(c['call']) : '?'));
  const planted = typeof scenario['planted'] === 'string' ? `, its planted program ${scenario['planted']}` : '';
  expect(out['ok'], `deep-show run accepts the scenario (its calls ${calls.join(', ')}${planted}): ${brief(out, 3000)}`).toBe(true);
  const replies = arr(out['replies'], 'deep-show run: replies').map((v, i) => obj(v, `deep-show run: replies[${i}]`));
  expect(replies.length, 'deep-show run: one reply per call').toBe(calls.length);
  return replies;
}

export const show = (doc: string, document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION, doc, document, include: ['issues'] });
export const evalCall = (doc: string): JsonObject => ({ call: 'eval', doc, t: '0s' });
export const verdict = (claim: string): JsonObject => ({ call: 'verdict', claim });

export type Plan = [number, number];
export type V3 = [number, number, number];

export function scene(title: string, items: Record<string, JsonObject>): JsonObject {
  const out: JsonObject = {};
  let k = 0;
  for (const [id, item] of Object.entries(items)) out[id] = { id, name: id, order: `a${String(k++).padStart(4, '0')}`, ...item };
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #1825 acceptance fixture.`, size: [640, 480],
    requires: { modules: { scene3d: '^1', building: '^1' } }, items: out,
  };
}

export const wall = (a: Plan, b: Plan, thickness = 0.2, at?: V3): JsonObject => ({
  kind: 'arch.wall@1',
  params: { a, b, thickness, height: 2.7, justify: 'center', outside: 'none', cut_height: 1.2 },
  ...(at ? { at: { pos: at } } : {}),
});

export const opening = (onWall: string, type: 'door' | 'window', atAlong: number, width: number): JsonObject => ({
  kind: 'arch.opening@1', parent: onWall,
  params: { wall: onWall, type, at_along: atAlong, width, height: type === 'door' ? 2.1 : 1.2, sill: type === 'door' ? 0 : 0.9 },
});

export const junctionDoc = (atAlong: number): JsonObject => scene('A 5.4 m wall met by another wall from 3.54 to 3.66 m along', {
  w: wall([0, 0], [5.4, 0]),
  meet: wall([3.6, 0], [3.6, 3], 0.12),
  win: opening('w', 'window', atAlong, 1),
});

export const endDoc = (atAlong: number): JsonObject => scene('A 4 m wall with a 1 m window near its end a', {
  w: wall([0, 0], [4, 0]),
  win: opening('w', 'window', atAlong, 1),
});

export const stairDoc = (): JsonObject => scene('A straight stair of 2.8 m rise', {
  stair: { kind: 'arch.stair@1', params: { type: 'straight', rise: RISE, width: 0.9 } },
});

export const ROOM: Plan[] = [[0, 0], [4, 0], [4, 3], [0, 3]];
export const zoneDoc = (gap: boolean): JsonObject => scene(gap ? 'A room whose south walls leave a 0.1 m gap' : 'A room whose walls close', {
  s1: wall([0, 0], [gap ? 2 - GAP / 2 : 2, 0]),
  s2: wall([gap ? 2 + GAP / 2 : 2, 0], [4, 0]),
  e: wall([4, 0], [4, 3]),
  n: wall([4, 3], [0, 3]),
  wst: wall([0, 3], [0, 0]),
  room: { kind: 'arch.zone@1', params: { outline: ROOM, holes: [], name: 'Room' } },
});

const UP: V3 = [0, 3, 0];
const HOUSE_WALLS: Record<string, JsonObject> = {
  g_s: wall([0, 0], [10, 0]),
  g_e: wall([10, 0], [10, 8]),
  g_n: wall([10, 8], [0, 8]),
  g_w: wall([0, 8], [0, 0]),
  g_i1: wall([5, 0], [5, 8]),
  g_i2: wall([0, 4], [5, 4]),
  u_s: wall([0, 0], [10, 0], 0.2, UP),
  u_e: wall([10, 0], [10, 8], 0.2, UP),
  u_n: wall([10, 8], [0, 8], 0.2, UP),
  u_w: wall([0, 8], [0, 0], 0.2, UP),
  u_i1: wall([4, 0], [4, 8], 0.2, UP),
  u_i2: wall([4, 4], [10, 4], 0.2, UP),
  u_i3: wall([7, 0], [7, 4], 0.2, UP),
};
const HOUSE_OPENINGS: [string, 'door' | 'window', number][] = [
  ['g_s', 'window', 1.5], ['g_s', 'door', 3.5], ['g_s', 'window', 7.5],
  ['g_e', 'window', 2], ['g_e', 'window', 6],
  ['g_n', 'window', 2.5], ['g_n', 'window', 7.5],
  ['g_w', 'window', 2], ['g_w', 'window', 6],
  ['g_i1', 'door', 2], ['g_i1', 'door', 6],
  ['g_i2', 'door', 2.5],
  ['u_s', 'window', 2], ['u_s', 'window', 5.5], ['u_s', 'window', 8.5],
  ['u_e', 'window', 2], ['u_e', 'window', 6],
  ['u_n', 'window', 3], ['u_n', 'window', 8],
  ['u_w', 'window', 4],
  ['u_i1', 'door', 2],
  ['u_i2', 'door', 1.5],
];
export const HOUSE_WALL_IDS = Object.keys(HOUSE_WALLS);
export const HOUSE_OPENING_IDS = HOUSE_OPENINGS.map(([w, , at]) => `${w}_o${String(at).replace('.', '_')}`);
export const HOUSE_RULED = ['z_ground', 'z_upper', 'stair'];

export function houseDoc(): JsonObject {
  const items: Record<string, JsonObject> = {
    l0: { kind: 'arch.level@1', params: { elevation: 0, height: 3 } },
    l1: { kind: 'arch.level@1', params: { elevation: 3, height: 3 } },
    ...HOUSE_WALLS,
  };
  HOUSE_OPENINGS.forEach(([w, type, at], k) => { items[HOUSE_OPENING_IDS[k]!] = opening(w, type, at, type === 'door' ? 0.9 : 1.2); });
  items['z_ground'] = { kind: 'arch.zone@1', params: { outline: [[0, 0], [5, 0], [5, 4], [0, 4]], holes: [], name: 'Hall', floor: 'l0' } };
  items['z_upper'] = { kind: 'arch.zone@1', params: { outline: [[4, 0], [7, 0], [7, 4], [4, 4]], holes: [], name: 'Bedroom', floor: 'l1' } };
  items['stair'] = { kind: 'arch.stair@1', params: { type: 'straight', rise: 3, width: 0.9 }, at: { pos: [5.12, 0, 6.5] } };
  return scene('A two-floor house of 13 walls and 22 openings', items);
}

export interface Issue { code: string; severity: string; ids: string[]; actual: JsonObject; fix: string; raw: JsonObject }
export function issuesOf(reply: JsonObject): Issue[] {
  const list = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  return list.map((o): Issue => ({
    code: String(o['code']), severity: String(o['severity']),
    ids: [...new Set((Array.isArray(o['ids']) ? o['ids'] : []).filter((x): x is string => typeof x === 'string').map((s) => s.split('#')[0]!))],
    actual: isObject(o['actual']) ? o['actual'] : {},
    fix: typeof o['fix'] === 'string' ? o['fix'] : JSON.stringify(o['fix'] ?? ''),
    raw: o,
  }));
}
const errorsNaming = (reply: JsonObject, id: string): Issue[] => issuesOf(reply).filter((i) => i.severity === 'error' && i.ids.includes(id));
const numbersIn = (v: JsonValue | undefined): number[] =>
  isNum(v) ? [v] : Array.isArray(v) ? v.flatMap(numbersIn) : isObject(v) ? Object.values(v).flatMap(numbersIn) : [];
const holdsNumber = (i: Issue, want: number): boolean => numbersIn(i.actual).some((n) => Math.abs(n - want) <= NUMBER_TOL);
const listed = (reply: JsonObject): string => brief(issuesOf(reply).map((i) => i.raw), 2000);

export function checksFailures(reply: JsonObject, what: string): string[] {
  const issues = issuesOf(reply);
  const notices = Array.isArray(reply['notices']) ? reply['notices'].filter(isObject) : [];
  return [
    ...[...notices, ...issues.map((i) => i.raw)].filter((n) => n['code'] === 'unknown_kind').map((n) => `${what}: an item is skipped as a kind the build doesn't know: ${brief(n, 600)}`),
    ...issues.filter((i) => i.severity === 'error').map((i) => `${what}: the check raises an error: ${brief(i.raw, 600)}`),
    ...(reply['outcome'] === 'presented' ? [] : [`${what}: the show's outcome is ${brief(reply['outcome'])}, not presented: ${brief(reply, 1500)}`]),
  ];
}

export function junctionFailures(reply: JsonObject): string[] {
  const all = issuesOf(reply).filter((i) => i.code === JUNCTION_CODE);
  const onWin = all.filter((i) => i.ids.includes('win'));
  if (!onWin.length) return [`win, the 1 m window at at_along 4.0, crosses the junction where meet meets w (3.54 to 3.66 m along), and no ${JUNCTION_CODE} issue names it; the issues: ${listed(reply)}`];
  const out: string[] = [];
  const issue = onWin[0]!;
  if (issue.severity !== 'error') out.push(`win: its ${JUNCTION_CODE} issue is a ${issue.severity}, not an error, so it is not refused`);
  if (!issue.ids.includes('meet')) out.push(`win: its ${JUNCTION_CODE} issue doesn't name the meeting wall meet: ids ${brief(issue.ids)}`);
  if (!issue.fix.toLowerCase().includes(JUNCTION_FIX)) out.push(`win: its ${JUNCTION_CODE} issue's fix is ${brief(issue.fix)}, not "${JUNCTION_FIX}"`);
  return out;
}

export function endFailures(reply: JsonObject): string[] {
  const named = errorsNaming(reply, 'win');
  if (!named.length) return [`win, whose edge is 0.02 m from its wall's end a, is not refused: no error names it; the issues: ${listed(reply)}`];
  if (!named.some((i) => i.actual['end'] === 'a')) return [`win: no error naming it names the wall's end a (actual.end "a"): ${brief(named.map((i) => i.raw), 1500)}`];
  return [];
}

export function riserFailures(reply: JsonObject): string[] {
  const named = errorsNaming(reply, 'stair');
  if (!named.length) return [`stair, built with risers of ${PLANTED_RISER.toFixed(4)} m, over ${RISER_MAX} m, is not refused: no error names it; the issues: ${listed(reply)}`];
  if (!named.some((i) => holdsNumber(i, PLANTED_RISER))) return [`stair: no error naming it names the riser height ${PLANTED_RISER.toFixed(4)} m in its actual: ${brief(named.map((i) => i.raw), 1500)}`];
  return [];
}

export function gapFailures(reply: JsonObject): string[] {
  const named = errorsNaming(reply, 'room');
  if (!named.length) return [`room, whose walls leave a ${GAP} m gap, is not refused: no error names it; the issues: ${listed(reply)}`];
  if (!named.some((i) => holdsNumber(i, GAP))) return [`room: no error naming it names the ${GAP} m gap in its actual: ${brief(named.map((i) => i.raw), 1500)}`];
  return [];
}

export interface Node { operator: string; item: string | null; key: string; run: string }
export function nodesOf(reply: JsonObject, what: string): Node[] {
  expect(reply['outcome'], `${what}: the frame was evaluated: ${brief(reply)}`).toBe('evaluated');
  return arr(reply['nodes'], `${what}: nodes`).map((v, i) => {
    const o = obj(v, `${what}: nodes[${i}]`);
    expect(typeof o['operator'] === 'string' && typeof o['key'] === 'string' && ['ran', 'hit', 'kept'].includes(String(o['run'])), `${what}: nodes[${i}] has an operator, a key and run: ran | hit | kept: ${brief(o, 400)}`).toBe(true);
    return { operator: o['operator'] as string, item: typeof o['item'] === 'string' ? o['item'] : null, key: o['key'] as string, run: o['run'] as string };
  });
}

export function rebuildFailures(before: Node[], after: Node[], items: readonly string[]): string[] {
  const builds = (nodes: Node[]): Map<string, Node> => new Map(nodes.filter((n) => n.operator === BUILD_OPERATOR && n.item !== null).map((n) => [n.item!, n]));
  const [was, now] = [builds(before), builds(after)];
  const out: string[] = [];
  for (const id of items) if (!was.has(id)) out.push(`${id} has no ${BUILD_OPERATOR} node in the frame before the check, so it was never built`);
  for (const n of after.filter((x) => x.run === 'ran' && x.operator.startsWith(BUILD_MODULE))) out.push(`the check ran ${n.operator}${n.item ? ` on ${n.item}` : ''} again`);
  for (const [id, n] of was) {
    const m = now.get(id);
    if (!m) out.push(`${id}'s ${BUILD_OPERATOR} node is gone from the frame after the check`);
    else if (m.key !== n.key) out.push(`${id}'s ${BUILD_OPERATOR} node changed its content key across the check`);
  }
  return out;
}

export interface RuleRun { item: string; rule: string; holds: boolean }
export interface Row { result: string; runs: RuleRun[] | null; raw: JsonObject }
export function rowOf(reply: JsonObject, req: string): Row | null {
  const rows = Array.isArray(reply['requirements']) ? reply['requirements'].filter(isObject) : [];
  const raw = rows.find((r) => r['id'] === req);
  if (!raw) return null;
  const runs = Array.isArray(raw['results'])
    ? raw['results'].filter(isObject).filter((r) => typeof r['item'] === 'string' && typeof r['rule'] === 'string' && typeof r['holds'] === 'boolean')
      .map((r): RuleRun => ({ item: r['item'] as string, rule: r['rule'] as string, holds: r['holds'] as boolean }))
    : null;
  return { result: String(raw['result']), runs, raw };
}

export function houseRuleFailures(row: Row | null): string[] {
  if (!row) return ['the verdict has no row for the kind_rules requirement'];
  const out: string[] = [];
  if (row.result !== 'PASS') out.push(`the kind_rules requirement is ${row.result}, not PASS: ${brief(row.raw, 1200)}`);
  if (!row.runs) return [...out, 'the kind_rules row lists no rule runs (`results`), so nothing shows a rule ran'];
  const runs = row.runs;
  for (const id of HOUSE_OPENING_IDS) if (!runs.some((r) => r.item === id && r.rule === JUNCTION_CODE)) out.push(`${JUNCTION_CODE} didn't run on the opening ${id}`);
  for (const id of HOUSE_RULED) if (!runs.some((r) => r.item === id)) out.push(`no kind rule ran on ${id}`);
  for (const r of runs.filter((x) => !x.holds)) out.push(`${r.rule} doesn't hold on ${r.item}`);
  return out;
}

export function judgeProblems(): string[] {
  const p: string[] = [];
  const hold = (ok: boolean, what: string): void => { if (!ok) p.push(what); };
  const reply = (issues: JsonObject[], outcome = 'refused'): JsonObject => ({ outcome, issues });
  const issue = (o: JsonObject): JsonObject => ({ check: 'document.validate', severity: 'error', path: 'items/win/params/at_along', what: '', fix: '', actual: {}, ...o });
  const good = issue({ code: JUNCTION_CODE, ids: ['win', 'meet'], fix: 'Set at between 4.21 and 4.85 m.' });
  hold(junctionFailures(reply([good])).length === 0, 'the junction judge passes the refusal it asks for');
  for (const [bad, what] of [
    [reply([]), 'no issue'],
    [reply([{ ...good, ids: ['win'] }]), 'no meeting wall'],
    [reply([{ ...good, fix: 'Set at between 0.55 and 2.99 m.' }]), 'another range'],
    [reply([{ ...good, severity: 'warning' }]), 'a warning'],
    [reply([{ ...good, code: 'opening.near-junction' }]), 'another code'],
    [reply([{ ...good, ids: ['w', 'meet'] }]), 'another item'],
  ] as const) {
    const f = junctionFailures(bad);
    hold(f.length > 0 && f[0]!.startsWith('win'), `the junction judge fails ${what}, naming the opening`);
  }
  hold(endFailures(reply([issue({ code: 'x', ids: ['win', 'w'], actual: { end: 'a' } })])).length === 0, 'the end judge passes end a');
  hold(endFailures(reply([issue({ code: 'x', ids: ['win'], actual: { end: 'b' } })])).length > 0, 'the end judge fails end b');
  hold(endFailures(reply([issue({ code: 'x', ids: ['win'], severity: 'warning', actual: { end: 'a' } })])).length > 0, 'the end judge fails a warning');
  hold(riserFailures(reply([issue({ code: 'x', ids: ['stair'], actual: { riser: PLANTED_RISER, risers: 15 } })])).length === 0, 'the riser judge passes the planted height');
  hold(riserFailures(reply([issue({ code: 'x', ids: ['stair'], actual: { riser: 0.175, risers: 16 } })])).length > 0, 'the riser judge fails the shipped height');
  hold(riserFailures(reply([issue({ code: 'x', ids: ['w'], actual: { riser: PLANTED_RISER } })])).length > 0, 'the riser judge fails another item');
  hold(gapFailures(reply([issue({ code: 'x', ids: ['room'], actual: { gap: 0.09999999999999987, at: [2, 0] } })])).length === 0, 'the gap judge passes a 0.1 m gap');
  hold(gapFailures(reply([issue({ code: 'x', ids: ['room'], actual: { gap: 0.2 } })])).length > 0, 'the gap judge fails a 0.2 m gap');
  hold(checksFailures(reply([], 'presented'), 'x').length === 0, 'the checks judge passes a presented show');
  hold(checksFailures(reply([good], 'presented'), 'x').length > 0, 'the checks judge fails an error');
  hold(checksFailures(reply([], 'refused'), 'x').length > 0, 'the checks judge fails a refusal');
  const node = (item: string, run: string, key = `k-${item}`): Node => ({ operator: BUILD_OPERATOR, item, key, run });
  const built = HOUSE_WALL_IDS.map((id) => node(id, 'ran'));
  hold(rebuildFailures(built, built.map((n) => ({ ...n, run: 'kept' })), HOUSE_WALL_IDS).length === 0, 'the rebuild judge passes a frame that keeps every build');
  hold(rebuildFailures(built, built.map((n, k) => ({ ...n, run: k === 3 ? 'ran' : 'kept' })), HOUSE_WALL_IDS).length > 0, 'the rebuild judge fails one rebuild');
  hold(rebuildFailures(built, [...built.map((n) => ({ ...n, run: 'kept' })), { operator: 'building.shade', item: 'g_s', key: 's', run: 'ran' }], HOUSE_WALL_IDS).length > 0, 'the rebuild judge fails a reshaded item');
  hold(rebuildFailures(built, [...built.map((n) => ({ ...n, run: 'kept' })), { operator: 'core.lower', item: 'g_s', key: 'l', run: 'ran' }], HOUSE_WALL_IDS).length === 0, 'the rebuild judge passes the lowering every frame runs');
  hold(rebuildFailures(built, built.map((n, k) => ({ ...n, run: 'kept', key: k === 3 ? 'other' : n.key })), HOUSE_WALL_IDS).length > 0, 'the rebuild judge fails a moved key');
  hold(rebuildFailures(built.slice(1), built.slice(1).map((n) => ({ ...n, run: 'kept' })), HOUSE_WALL_IDS).length > 0, 'the rebuild judge fails an item never built');
  const runs = (holds: boolean, skip = ''): JsonObject => ({ requirements: [{ id: 'r', result: 'PASS', results: [
    ...HOUSE_OPENING_IDS.filter((id) => id !== skip).map((item) => ({ doc: 'd', item, rule: JUNCTION_CODE, holds })),
    ...HOUSE_RULED.map((item) => ({ doc: 'd', item, rule: 'zone-or-stair', holds: true })),
  ] }] });
  hold(houseRuleFailures(rowOf(runs(true), 'r')).length === 0, 'the rules judge passes every rule run and holding');
  hold(houseRuleFailures(rowOf(runs(false), 'r')).length > 0, 'the rules judge fails a run that does not hold');
  hold(houseRuleFailures(rowOf(runs(true, HOUSE_OPENING_IDS[5]!), 'r')).length > 0, 'the rules judge fails an opening no rule ran on');
  hold(houseRuleFailures(rowOf({ requirements: [{ id: 'r', result: 'INCONCLUSIVE' }] }, 'r')).length > 0, 'the rules judge fails a row with no runs');
  hold(HOUSE_WALL_IDS.length === 13 && new Set(HOUSE_OPENING_IDS).size === 22, 'the house has 13 walls and 22 openings');
  return p;
}

export function judgesFailTheirPlants(): void {
  none(judgeProblems(), 'the judges on their planted sets (each line is what a judge should have done)');
}
