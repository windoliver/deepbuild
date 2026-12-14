import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const LANES = ['quick', 'full', 'cross', 'oracle'];
const SHIPPED = join(root, 'parity', 'lanes');
const PLANTED = ['trusts_exit_code', 'total_from_found', 'twin_found_as_failed', 'carry_by_commit', 'names_from_list', 'waived_covers', 'drops_unknown_names', 'registry_from_file'];
const RANK = ['FAIL', 'INVALID', 'BLOCKED', 'PASS'];
const worst = (verdicts) => verdicts.reduce((a, b) => (RANK.indexOf(b) < RANK.indexOf(a) ? b : a), 'PASS');
const DAY = 86_400_000;

function usage() {
  console.error('usage: node scripts/lane-cases.mjs run --cases <list> --runner <exe> --tool <exe> | report | check [--cases <list> --tool <exe>]  [--store <dir>] [--commit <id>] [--now <time>] [--waivers <file>] [--planted <name>]');
  console.error('A list is lane.cases@1 {lane: quick | full | cross | oracle, cases: [{id, fixture, needs: [feature], twin_of?, covers?: [name]}]}, its fixture paths read from its folder (#1789).');
  console.error('A runner answers `list` with {"found": id} lines and `run` with {"started": id}, {"case": id, "result": "pass" | "fail" | "skip"} and at most one {"summary": {passed, failed, skipped}} line.');
  console.error('A tool answers `features` with {"features": [...]} and `registries` with {"registries": {name: [...]}} as its last line; a waivers file is {"waivers": [{case, reason, since}]}.');
  process.exit(2);
}
const [command, ...rest] = process.argv.slice(2);
const options = {};
for (let args = rest; args.length;) {
  const arg = args.shift();
  if (!['--cases', '--runner', '--tool', '--store', '--commit', '--now', '--waivers', '--planted'].includes(arg) || !args.length) usage();
  options[arg.slice(2)] = args.shift();
}
const planted = options.planted ?? null;
if (planted !== null && !PLANTED.includes(planted)) usage();
if (!['run', 'report', 'check'].includes(command) || (command === 'run' && !(options.cases && options.runner && options.tool))) usage();
const now = Date.parse(options.now ?? new Date().toISOString());
if (Number.isNaN(now)) usage();

function ask(program, args) {
  const result = spawnSync(program, args, { encoding: 'utf8', maxBuffer: 2 ** 30, stdio: ['ignore', 'pipe', 'inherit'] });
  const rows = (result.stdout ?? '').split('\n').flatMap((line) => {
    try {
      const row = JSON.parse(line);
      return row && typeof row === 'object' ? [row] : [];
    } catch {
      return [];
    }
  });
  return { status: result.error ? null : result.status, rows };
}
const fromTool = (key) => {
  const value = ask(options.tool, [key]).rows.at(-1)?.[key];
  return value && typeof value === 'object' ? value : null;
};

function readList(path) {
  const list = JSON.parse(readFileSync(path, 'utf8'));
  const ids = (list?.cases ?? []).map((c) => c?.id);
  if (list?.schema !== 'lane.cases@1' || !LANES.includes(list.lane) || !Array.isArray(list.cases) || !ids.every((id) => typeof id === 'string') || new Set(ids).size !== ids.length) {
    throw Error(`${path} isn't a lane.cases@1 list: {"schema": "lane.cases@1", "lane": ${LANES.join(' | ')}, "cases": [{id, fixture, needs, twin_of?, covers?}]} with each id once`);
  }
  return list;
}
const readWaivers = () => (options.waivers ? JSON.parse(readFileSync(options.waivers, 'utf8')).waivers ?? [] : []);

function coverage(list, registries, waivers, groups) {
  const findings = [];
  const shippedAll = new Set(Object.values(registries).flat());
  for (const c of list.cases) {
    for (const name of c.covers ?? []) {
      if (!shippedAll.has(name) && planted !== 'drops_unknown_names') findings.push({ verdict: 'INVALID', reason: `case ${c.id} covers ${name}, which no registry of the built tool holds` });
    }
  }
  const waiverOf = (id) => waivers.find((w) => w.case === id) ?? null;
  const counts = (c) => (!waiverOf(c.id) || planted === 'waived_covers') && (groups === null || groups[c.id] === 'run');
  const table = Object.entries(registries).map(([registry, names]) => {
    const shipped = planted === 'names_from_list' ? names.filter((name) => list.cases.some((c) => c.covers?.includes(name))) : names;
    const notCovered = shipped.flatMap((name) => {
      const cases = list.cases.filter((c) => c.covers?.includes(name));
      if (cases.some(counts)) return [];
      const waiver = cases.map((c) => waiverOf(c.id)).find(Boolean);
      findings.push({ verdict: 'BLOCKED', reason: `${registry} ${name} is shipped and no case that ran covers it${waiver ? `; its case ${waiver.case} is waived` : ''}` });
      return [{ name, waived: waiver ? { case: waiver.case, reason: waiver.reason, since: waiver.since } : null }];
    });
    return { registry, shipped: shipped.length, covered: shipped.length - notCovered.length, not_covered: notCovered };
  });
  return { findings, coverage: table };
}

function registriesOf(listPath) {
  if (planted === 'registry_from_file') return JSON.parse(readFileSync(join(dirname(listPath), 'registries.json'), 'utf8'));
  return fromTool('registries');
}

function observe() {
  const found = ask(options.runner, ['list']);
  const ran = ask(options.runner, ['run']);
  return { found: found.rows.filter((r) => typeof r.found === 'string').map((r) => r.found), rows: ran.rows, status: ran.status, listed: found.status !== null };
}

function reconcile(list, listPath, features, seen, registries, waivers) {
  const findings = [];
  if (!seen.listed) findings.push({ verdict: 'BLOCKED', reason: `the runner ${options.runner} could not be started to list its cases` });
  const found = new Set(seen.found);
  const started = seen.rows.filter((r) => typeof r.started === 'string').map((r) => r.started);
  const results = new Map(seen.rows.filter((r) => typeof r.case === 'string').map((r) => [r.case, r.result]));
  const summaries = seen.rows.filter((r) => r.summary && typeof r.summary === 'object').map((r) => r.summary);
  const stopper = started.find((id) => !results.has(id)) ?? null;
  const folder = dirname(listPath);
  const cases = list.cases.map((c) => {
    if (!found.has(c.id)) {
      const absent = (c.needs ?? []).filter((feature) => !features.includes(feature));
      const reason = !existsSync(resolve(folder, c.fixture)) ? `${c.id}: its fixture path ${c.fixture} is absent`
        : absent.length ? `${c.id}: it needs ${absent.join(', ')}, absent from the build` : `${c.id}: the runner found no such case`;
      return { id: c.id, group: 'not_found', verdict: 'BLOCKED', reason };
    }
    if (results.has(c.id)) {
      const result = results.get(c.id);
      if (result === 'skip') return { id: c.id, group: 'skipped', verdict: 'BLOCKED', reason: `${c.id}: skipped` };
      if (c.twin_of) return result === 'pass' ? { id: c.id, group: 'run', verdict: 'INVALID', reason: `${c.id}: a planted-fault twin of ${c.twin_of} that passes` } : { id: c.id, group: 'run', verdict: 'PASS', reason: `${c.id}: failed, as a planted-fault twin must` };
      return { id: c.id, group: 'run', verdict: result === 'pass' ? 'PASS' : 'FAIL', reason: result === 'pass' ? null : `${c.id}: ${result === 'fail' ? 'failed' : `answered ${JSON.stringify(result)}`}` };
    }
    if (started.includes(c.id)) return { id: c.id, group: 'errored', verdict: 'FAIL', reason: `${c.id}: started, with no result` };
    return { id: c.id, group: 'not_run', verdict: 'BLOCKED', reason: stopper ? `${c.id}: found, never started; the run stopped in ${stopper}` : `${c.id}: found, never started` };
  });
  const groups = Object.fromEntries(cases.map((c) => [c.id, c.group]));
  for (const twin of list.cases.filter((c) => c.twin_of)) {
    const parent = cases.find((c) => c.id === twin.twin_of);
    if (!parent) {
      findings.push({ verdict: 'INVALID', reason: `${twin.id} is a twin of ${twin.twin_of}, which has no row in the list` });
      continue;
    }
    const counted = groups[twin.id] === 'run' || (planted === 'twin_found_as_failed' && found.has(twin.id));
    if (!counted) Object.assign(parent, { verdict: 'INVALID', reason: `${parent.id}: its planted-fault twin ${twin.id} is not in run (${groups[twin.id]})` });
    else if (results.get(twin.id) === 'pass') Object.assign(parent, { verdict: 'INVALID', reason: `${parent.id}: its planted-fault twin ${twin.id} passes` });
  }
  for (const id of found) if (!list.cases.some((c) => c.id === id)) findings.push({ verdict: 'INVALID', reason: `${id}: found by the runner, with no row in the list` });
  for (const summary of summaries) {
    const said = ['passed', 'failed', 'skipped'].reduce((sum, key) => sum + (Number(summary[key]) || 0), 0);
    if (said !== results.size) {
      const missing = [...found].filter((id) => !results.has(id));
      findings.push({ verdict: 'INVALID', reason: `the runner's summary counts ${said} cases over ${results.size} result rows${missing.length ? `; no row for ${missing.join(', ')}` : ''}` });
    }
  }
  if (registries === null) findings.push({ verdict: 'BLOCKED', reason: `the tool ${options.tool} lists no registries` });
  const covered = coverage(list, registries ?? {}, waivers, groups);
  findings.push(...covered.findings);
  const count = (group) => cases.filter((c) => c.group === group).length;
  const counts = {
    planned: planted === 'total_from_found' ? list.cases.filter((c) => found.has(c.id)).length : list.cases.length,
    found: list.cases.filter((c) => found.has(c.id)).length,
    run: count('run'), skipped: count('skipped'), errored: count('errored'), not_run: count('not_run'), not_found: count('not_found'),
  };
  const verdict = planted === 'trusts_exit_code' ? (seen.status === 0 ? 'PASS' : 'FAIL') : worst([...cases.map((c) => c.verdict), ...findings.map((f) => f.verdict)]);
  return { verdict, counts, cases, findings, coverage: covered.coverage };
}

const store = resolve(options.store ?? join(homedir(), '.deepbuild', 'lane-cases'));
const commit = options.commit ?? spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout?.trim();
function load(name) {
  try {
    return JSON.parse(readFileSync(join(store, `${name}.json`), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}
function save(name, value) {
  mkdirSync(store, { recursive: true });
  const file = join(store, `${name}.json`);
  writeFileSync(`${file}.${process.pid}`, `${JSON.stringify(value)}\n`);
  renameSync(`${file}.${process.pid}`, file);
}

function run() {
  if (!commit) return [{ verdict: 'BLOCKED', reason: 'no --commit, and git names no HEAD here' }, 1];
  const list = readList(options.cases);
  const digest = `sha256:${createHash('sha256').update(readFileSync(options.cases)).digest('hex')}`;
  const told = fromTool('features');
  const features = Array.isArray(told) ? [...told].sort() : [];
  const key = planted === 'carry_by_commit' ? commit : JSON.stringify([commit, digest, features]);
  const observed = load('observed');
  const seen = (observed[key] ??= observe());
  save('observed', observed);
  const record = { lane: list.lane, commit, digest, features, ...reconcile(list, options.cases, features, seen, registriesOf(options.cases), readWaivers()) };
  if (!Array.isArray(told)) record.findings.push({ verdict: 'BLOCKED', reason: `the tool ${options.tool} lists no build features` });
  if (!Array.isArray(told)) record.verdict = worst([record.verdict, 'BLOCKED']);
  const records = load(`lanes-${commit}`);
  records[list.lane] = record;
  save(`lanes-${commit}`, records);

  for (const c of record.cases.filter((c) => c.verdict !== 'PASS')) console.log(`${c.verdict} lane ${list.lane}: ${c.reason}`);
  for (const f of record.findings) console.log(`${f.verdict} lane ${list.lane}: ${f.reason}`);
  console.log(`${record.verdict} lane ${list.lane}: ${record.counts.run} of ${record.counts.planned} planned cases run; ${countsText(record.counts)}`);
  return [record, record.verdict === 'PASS' ? 0 : 1];
}

const countsText = (counts) => Object.entries(counts).map(([key, n]) => `${key} ${n}`).join(', ');
const ageOf = (since) => Math.floor((now - Date.parse(since)) / DAY);

function report() {
  const lanes = Object.values(load(`lanes-${commit}`)).map((r) => ({
    lane: r.lane, digest: r.digest, features: r.features, verdict: r.verdict, counts: r.counts,
    coverage: r.coverage.map((c) => ({ ...c, not_covered: c.not_covered.map((n) => ({ ...n, waived: n.waived && { ...n.waived, age_days: ageOf(n.waived.since) } })) })),
  }));
  for (const lane of lanes) {
    console.log(`${lane.verdict} lane ${lane.lane}: ${countsText(lane.counts)}`);
    for (const c of lane.coverage) {
      console.log(`lane ${lane.lane} ${c.registry}: ${c.covered} of ${c.shipped} shipped names covered`);
      for (const n of c.not_covered) console.log(`lane ${lane.lane} ${c.registry}: ${n.name} not covered${n.waived ? `; its case ${n.waived.case} waived ${n.waived.age_days} days ago: ${n.waived.reason}` : ''}`);
    }
  }
  return [{ commit, lanes }, 0];
}

function check() {
  const lists = options.cases ? [options.cases] : existsSync(SHIPPED) ? readdirSync(SHIPPED).filter((f) => f.endsWith('.cases.json')).sort().map((f) => join(SHIPPED, f)) : [];
  if (!lists.length) {
    console.log('lane cases: no committed case list under parity/lanes, so nothing to check');
    return [{ verdict: 'PASS', findings: [], coverage: [] }, 0];
  }
  const findings = [], table = [];
  for (const path of lists) {
    let list;
    try {
      list = readList(path);
    } catch (error) {
      findings.push({ verdict: 'INVALID', reason: error.message });
      continue;
    }
    for (const twin of list.cases.filter((c) => c.twin_of && !list.cases.some((p) => p.id === c.twin_of))) findings.push({ verdict: 'INVALID', reason: `${path}: ${twin.id} is a twin of ${twin.twin_of}, which has no row in the list` });
    const registries = options.tool ? registriesOf(path) : null;
    if (registries === null) {
      findings.push({ verdict: 'BLOCKED', reason: `${path}: ${options.tool ? `the tool ${options.tool} lists no registries` : 'no built tool named (--tool)'}` });
      continue;
    }
    const covered = coverage(list, registries, readWaivers(), null);
    findings.push(...covered.findings);
    table.push(...covered.coverage.map((c) => ({ lane: list.lane, ...c })));
  }
  for (const f of findings) console.log(`${f.verdict} lane cases: ${f.reason}`);
  const verdict = worst(findings.map((f) => f.verdict));
  if (verdict === 'PASS') console.log(`PASS lane cases: ${lists.length} list${lists.length === 1 ? '' : 's'} checked, every shipped name covered`);
  return [{ verdict, findings, coverage: table }, verdict === 'PASS' ? 0 : 1];
}

const [answer, status] = command === 'run' ? run() : command === 'report' ? report() : check();
console.log(JSON.stringify(answer));
process.exitCode = status;
