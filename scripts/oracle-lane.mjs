import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const RANK = ['FAIL', 'INVALID', 'INCONCLUSIVE', 'BLOCKED', 'PASS'];
const COLOR_PASSES = ['base_color', 'direct', 'display', 'final'];
const TRACEBACK = 'Traceback (most recent call last)';
const BEFORE_FINAL = ['base_color', 'normal', 'depth', 'direct', 'shadow'];
const CEILING = { subject: 0.95, p95: 0.99 };
const IOU_FLOOR = 0.98;
const OVER_BASELINE = { flip: 0.03, structure: 0.03, color: 0.75 };
const CRUSHED_OVER = 0.05;
const OBSERVATIONS = ['exposure_tone', 'color_cast', 'crushed_shadows', 'clipped_highlights', 'missing_item', 'extra_item', 'wrong_material', 'framing', 'other'];
const mode = process.argv[2] === 'cross' ? 'cross' : 'oracle';

const requests = readFileSync(0, 'utf8').split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line));
const { suite: suitePath, store, planted = null, commit = null, base = null } = requests[0] ?? {};
const suite = suitePath ? JSON.parse(readFileSync(suitePath, 'utf8')) : { fixtures: [], lanes: {} };
const lane = suite.lanes?.[mode] ?? {};
const tools = lane.tools ?? {};
const fixtures = new Map(suite.fixtures.map((f) => [f.name, f]));

const bytesHash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const built = (name) => resolvePath(root, process.env.CARGO_TARGET_DIR ?? 'target', 'debug', name);
const sha256 = (value) => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(canonical(value))).digest('hex');
const canonical = (v) => (Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])])) : v);
const resolve = (path) => (path.startsWith('~/') ? join(homedir(), path.slice(2)) : isAbsolute(path) ? path : join(root, path));
const worst = (verdicts) => RANK.find((v) => verdicts.includes(v)) ?? 'PASS';
const storeFile = (name) => join(store ?? join(homedir(), '.deepbuild', 'parity-suite'), name);
const load = (name, empty) => { try { return JSON.parse(readFileSync(storeFile(name), 'utf8')); } catch { return empty; } };
const save = (name, value) => { mkdirSync(storeFile(''), { recursive: true }); writeFileSync(storeFile(name), `${JSON.stringify(value)}\n`); };
const work = (() => { mkdirSync(storeFile('oracle-work'), { recursive: true }); return mkdtempSync(join(storeFile('oracle-work'), 'run-')); })();
const cacheDir = (key) => storeFile(join('oracle-cache', key));

function setAt(doc, pointer, value) {
  const keys = pointer.replace(/^\//, '').split('/').map((k) => k.replace(/~1/g, '/').replace(/~0/g, '~'));
  let at = doc;
  for (const k of keys.slice(0, -1)) at = at[k] ??= {};
  at[keys.at(-1)] = value;
  return doc;
}
const variantOf = (doc, sets) => sets.reduce((d, [pointer, value]) => setAt(d, pointer, value), structuredClone(doc));

const raised = new Map();
const seenAsks = new Set();
function ask(id, tool, what, fixture, extra = {}) {
  seenAsks.add(id);
  const entry = raised.get(id) ?? { id, tool, what, fixtures: [], ...extra };
  if (!entry.fixtures.includes(fixture)) entry.fixtures.push(fixture);
  raised.set(id, entry);
}

function isRunner(path) {
  try {
    if (!statSync(path).isFile()) return false;
    accessSync(path, constants.X_OK);
    return true;
  } catch { return false; }
}

function call(argv, dir, request) {
  rmSync(join(dir, 'out'), { recursive: true, force: true });
  mkdirSync(join(dir, 'out'), { recursive: true });
  const path = join(dir, 'request.json');
  writeFileSync(path, `${JSON.stringify({ ...request, out: join(dir, 'out') }, null, 2)}\n`);
  const started = Date.now();
  const run = spawnSync(argv[0], [...argv.slice(1), path], { cwd: dir, encoding: 'utf8', maxBuffer: 2 ** 28 });
  let result = null;
  try { result = JSON.parse(readFileSync(join(dir, 'out', 'result.json'), 'utf8')); } catch { result = null; }
  return { run, result, started, out: join(dir, 'out') };
}

const blocked = (reason, extra = {}) => ({ verdict: 'BLOCKED', reason, ...extra });

function side(name, argv, dir, docPath, fixture, variant) {
  const request = { fixture: fixture.name, variant, document: docPath, ids: idsOf(JSON.parse(readFileSync(docPath, 'utf8'))), settings: { ...(fixture.settings ?? {}), ...(lane.sensor_fit ? { sensor_fit: lane.sensor_fit } : {}) }, strict: !(fixture.allow ?? []).length, allow: fixture.allow ?? [], ...(fixture.assets ? { assets: Object.fromEntries(Object.entries(fixture.assets).map(([sha, path]) => [sha, resolve(path)])) } : {}) };
  const described = call(argv, join(dir, name), { ...request, mode: 'describe' });
  if (described.run.error) return blocked(`runner_missing: ${argv[0]} can't be started (${described.run.error.code ?? described.run.error.message})`);
  const d = described.result;
  if (!d) return blocked(`no_output: ${name}'s runner wrote no result.json on describe (exit ${described.run.status})`);
  if (d.missing) return blocked(`tool_missing: ${d.missing}`, { missing: d.missing });
  const key = sha256({ tool: d.tool, runner: d.runner, effective: Object.fromEntries(Object.entries(d.renderers ?? {}).map(([k, r]) => [k, { effective: r.effective, time_limit: r.time_limit ?? null, requested: r.samples?.requested ?? null, view_transform: r.view_transform ?? null }])), environment: { color_config: d.environment?.color_config ?? null, addons: d.environment?.addons ?? [] }, translation: d.translation ?? null, document: sha256(readFileSync(docPath, 'utf8')), ...(mode === 'cross' ? { cross: name } : {}) });
  const environmentFault = hermetic(d.environment);
  if (environmentFault) return { ...blocked(environmentFault), key, cache: 'miss', described: d };
  const kept = cacheDir(key);
  if (existsSync(join(kept, 'result.json'))) {
    const result = JSON.parse(readFileSync(join(kept, 'result.json'), 'utf8'));
    cpSync(kept, described.out, { recursive: true });
    return { verdict: 'PASS', key, cache: 'hit', result, out: kept, described: d };
  }
  const rendered = call(argv, join(dir, name), { ...request, mode: 'render' });
  const r = rendered.result;
  const trusting = planted === 'trusts_exit_zero';
  const base = { key, cache: 'miss', described: d };
  if (!trusting && `${rendered.run.stderr ?? ''}${rendered.run.stdout ?? ''}`.includes(TRACEBACK)) return { ...blocked(`script_error: ${name}'s runner printed a traceback and exited ${rendered.run.status}`), ...base };
  if (rendered.run.status !== 0 && !trusting) return { ...blocked(`runner_failed: ${name}'s runner exited ${rendered.run.status}`), ...base };
  if (!r) return { ...blocked(`no_output: ${name}'s runner wrote no result.json`), ...base };
  if (!trusting) {
    const stale = [join(rendered.out, 'result.json'), ...frameFiles(r).map((f) => join(rendered.out, f))].find((f) => !existsSync(f) || statSync(f).mtimeMs < rendered.started);
    if (stale) return { ...blocked(`stale_output: ${stale.slice(rendered.out.length + 1)} is ${existsSync(stale) ? 'older than the render\'s start' : 'missing'}`), ...base };
  }
  const renderFault = hermetic(r.environment);
  if (renderFault) return { ...blocked(renderFault), ...base };
  if ((r.environment?.color_config ?? null) !== (d.environment?.color_config ?? null)) return { ...blocked(`color_config: the render ran under ${r.environment?.color_config} and its result is keyed by ${d.environment?.color_config}`), ...base };
  rmSync(kept, { recursive: true, force: true });
  mkdirSync(kept, { recursive: true });
  cpSync(rendered.out, kept, { recursive: true });
  return { verdict: 'PASS', ...base, result: r, out: kept };
}

function hermetic(environment = {}) {
  if (environment.startup_file) return `startup_file: the tool loaded ${environment.startup_file}`;
  if ((environment.addons ?? []).length) return `addons: the tool loaded ${environment.addons.join(', ')}`;
  return null;
}
const frameFiles = (result) => Object.values(result?.renderers ?? {}).flatMap((r) => Object.values(r.frames ?? {}));
const idsOf = (doc) => Object.fromEntries(Object.keys(doc.items ?? {}).map((id, i) => [id, i + 1]));

function frame(out, renderer, pass) {
  const file = renderer?.frames?.[pass];
  if (!file) return null;
  try { return JSON.parse(readFileSync(join(out, file), 'utf8')); } catch { return null; }
}

const toned = new Map();
function toneMapped(f) {
  const id = sha256(JSON.stringify([f.width, f.height, f.channels, f.data]));
  if (toned.has(id)) return toned.get(id);
  const pixels = [];
  for (let i = 0; i < f.width * f.height; i += 1) pixels.push([0, 1, 2].map((c) => f.data[i * f.channels + Math.min(c, f.channels - 1)]));
  const evidence = mkdtempSync(join(tmpdir(), 'deep-oracle-tone-'));
  let answer;
  try {
    const run = spawnSync(built('deep-show'), ['run'], { cwd: root, input: `${JSON.stringify({ evidence, calls: [{ call: 'formula', name: 'tone', inputs: pixels }] })}\n`, encoding: 'utf8', maxBuffer: 2 ** 30 });
    answer = JSON.parse((run.stdout ?? '').split('\n')[0]).replies[0];
  } catch { answer = null; } finally { rmSync(evidence, { recursive: true, force: true }); }
  const mapped = answer?.ok ? { width: f.width, height: f.height, channels: 3, data: answer.outputs.flat() } : null;
  toned.set(id, mapped);
  return mapped;
}

function score(a, b, region) {
  if (!a || !b || a.width !== b.width || a.height !== b.height || a.channels !== b.channels) return null;
  let sum = 0, count = 0;
  for (let i = 0; i < a.width * a.height; i += 1) {
    if (region && !region(i)) continue;
    let d = 0;
    for (let c = 0; c < a.channels; c += 1) d += Math.abs(a.data[i * a.channels + c] - b.data[i * b.channels + c]);
    sum += d / a.channels;
    count += 1;
  }
  return count ? sum / count : null;
}

function substitutionOf(translation, doc, item) {
  const touched = [item, doc.items?.[item]?.material].filter(Boolean);
  for (const id of touched) {
    for (const [field, how] of Object.entries(translation?.items?.[id] ?? {})) {
      if (how && typeof how === 'object' && how.touches === 'color') return `${id} ${field} → ${how.used}`;
    }
  }
  return null;
}

function compare(fixture, doc, ours, theirs) {
  const offline = theirs.result.renderers?.offline;
  const realtime = theirs.result.renderers?.realtime;
  const oursR = ours.result.renderers?.offline;
  const ids = idsOf(doc);
  const oursIds = frame(ours.out, oursR, 'object_id');
  return (fixture.comparisons ?? []).map((c) => {
    const row = { name: c.name, pass: c.pass, ...(c.item ? { item: c.item } : {}) };
    const region = c.item ? (i) => oursIds?.data[i] === ids[c.item] : null;
    if (c.item && !oursIds) return { ...row, verdict: 'BLOCKED', reason: 'no_object_id: our side wrote no object_id pass' };
    if (c.pass === 'display') {
      const [mine, yours] = [oursR?.view_transform ?? {}, offline?.view_transform ?? {}];
      const same = planted === 'transforms_by_name' ? mine.name === yours.name : mine.digest === yours.digest;
      if (!same) return { ...row, verdict: 'BLOCKED', reason: `view_transform: theirs ${yours.digest} and ours ${mine.digest} differ` };
    }
    const read = (out, r) => {
      if (c.pass !== 'final') return frame(out, r, c.pass);
      const linear = frame(out, r, 'scene_linear');
      return linear && toneMapped(linear);
    };
    const [a, b] = [read(ours.out, oursR), read(theirs.out, offline)];
    if (c.pass === 'final' && (!a || !b)) return { ...row, verdict: 'BLOCKED', reason: 'no_tone_map: a scene_linear frame is missing or our tone map did not run; build deep-show with cargo build --locked -p deep-show' };
    const s = score(a, b, region);
    if (s === null) return { ...row, verdict: 'BLOCKED', reason: `no_frame: the ${c.pass} frames are missing or differ in size` };
    let theirsScore = null;
    if (realtime && planted !== 'report_ours_only') theirsScore = score(read(theirs.out, realtime), b, region);
    const realtimeText = planted === 'report_ours_only' ? {} : { realtime: theirsScore === null ? 'no real-time reference' : s > theirsScore ? `${(s - theirsScore).toFixed(2)} past the outside real-time path` : 'within the outside real-time path' };
    const limit = (theirsScore ?? 0) + c.max;
    let verdict = s <= limit ? 'PASS' : 'FAIL';
    let reason = verdict === 'PASS' ? null : `score ${s.toFixed(4)} past ${limit.toFixed(4)}`;
    const substituted = c.item && COLOR_PASSES.includes(c.pass) ? substitutionOf(theirs.result.translation, doc, c.item) : null;
    if (substituted) [verdict, reason] = ['INCONCLUSIVE', `substituted: ${substituted}`];
    return { ...row, verdict, reason, score: s, ...realtimeText, ...(theirsScore === null ? {} : { theirs: theirsScore }) };
  });
}

const fixtureHash = (fixture) => sha256({ document: documentOf(fixture), settings: fixture.settings ?? {} });
function squareFault(fixture) {
  const [w, h] = fixture.settings?.resolution ?? [];
  return fixture.perceptual && w !== h && !lane.sensor_fit ? `not_square: ${w}x${h} and the lane wrote no sensor fit` : null;
}

let flipCheck;
function flipChecked() {
  if (flipCheck !== undefined) return flipCheck;
  const bin = built('deep-oracle');
  if (!existsSync(bin)) return (flipCheck = 'flip_check: deep-oracle isn\'t built; build it with scripts/lease cargo build --locked -p deep-oracle');
  const shifted = planted === 'flip_test_shifted';
  const id = bytesHash(readFileSync(bin));
  const passed = load('oracle-check.json', {});
  if (!shifted && passed[id]) return (flipCheck = null);
  const run = spawnSync(bin, ['check', ...(shifted ? ['--planted', 'test_shifted'] : [])], { cwd: root, encoding: 'utf8' });
  let answer = null;
  try { answer = JSON.parse((run.stdout ?? '').trim().split('\n').at(-1)); } catch { answer = null; }
  if (answer?.verdict !== 'PASS') return (flipCheck = `flip_check: ${answer?.reason ?? `deep-oracle check answered ${answer?.verdict ?? `nothing, exit ${run.status}`}`}`);
  if (!shifted) save('oracle-check.json', { ...passed, [id]: { mean: answer.mean, flip_commit: answer.flip_commit } });
  return (flipCheck = null);
}

function oracleCompare(request) {
  const run = spawnSync(built('deep-oracle'), ['compare'], { cwd: root, input: JSON.stringify(request), encoding: 'utf8', maxBuffer: 2 ** 28 });
  try { return JSON.parse((run.stdout ?? '').trim().split('\n').at(-1)); } catch { return { error: `deep-oracle compare answered nothing, exit ${run.status}` }; }
}

function finalOf(s) {
  const r = s.result.renderers?.offline;
  const linear = frame(s.out, r, 'scene_linear');
  return { toned: linear && toneMapped(linear), ids: r?.frames?.object_id ? join(s.out, r.frames.object_id) : null };
}

function finalJudged(fixture, dir, oracleSide, oursSide, names, edit) {
  const [o, u] = [finalOf(oracleSide), finalOf(oursSide)];
  if (!o.toned || !u.toned) return { blocked: 'no_tone_map: a scene_linear frame is missing or our tone map did not run; build deep-show with cargo build --locked -p deep-show' };
  if (!o.ids || !u.ids) return { blocked: 'no_object_id: a side wrote no object_id pass' };
  const checked = flipChecked();
  if (!existsSync(built('deep-oracle'))) return { blocked: checked };
  mkdirSync(dir, { recursive: true });
  const file = (name, f) => { writeFileSync(join(dir, name), JSON.stringify(f)); return join(dir, name); };
  const p = fixture.perceptual;
  const answer = oracleCompare({
    oracle: { frame: file('oracle.json', o.toned), ids: o.ids }, ours: { frame: file('ours.json', u.toned), ids: u.ids },
    subject: p.subject ? idsOf(documentOf(fixture))[p.subject] ?? null : null, pooling: p.pooling ?? 'p95', edit: edit ?? null, pictures: join(dir, 'pictures'),
  });
  if (answer.blank) return { blank: `blank_guard: ${names[answer.blank.side]}'s final frame is blank (${answer.blank.dark_share.toFixed(3)} of its pixels at luma 0.06 or under)` };
  if (checked) return { blocked: checked };
  if (answer.error) return { blocked: `oracle: ${answer.error}` };
  return { numbers: answer };
}

function guardsOf(n, p, baseline) {
  const ceiling = p.ceiling ?? CEILING[p.pooling] ?? CEILING.p95;
  const floor = p.iou_floor ?? IOU_FLOOR;
  const over = (name, value, from) => (typeof from !== 'number'
    ? { name, value, limit: null, verdict: 'BLOCKED', why: `${name}: no baseline` }
    : { name, value, limit: from + OVER_BASELINE[name], verdict: value <= from + OVER_BASELINE[name] ? 'PASS' : 'FAIL', why: `${name}: ${value.toFixed(4)} past its baseline's ${from.toFixed(4)} + ${OVER_BASELINE[name]}` });
  const crushedLimit = n.crushed.oracle + CRUSHED_OVER;
  return [
    over('flip', n.flip, baseline?.flip),
    over('structure', n.gmsd, baseline?.gmsd),
    over('color', n.delta_e, baseline?.delta_e),
    { name: 'crushed_blacks', value: n.crushed.ours, limit: crushedLimit, verdict: n.crushed.ours <= crushedLimit ? 'PASS' : 'FAIL', why: `crushed_blacks: ${n.crushed.ours.toFixed(4)} of our pixels crushed to black, past the oracle frame's ${n.crushed.oracle.toFixed(4)} + ${CRUSHED_OVER}` },
    { name: 'silhouette_iou', value: n.iou, limit: floor, verdict: n.iou >= floor ? 'PASS' : 'FAIL', why: `silhouette_iou: IoU ${n.iou.toFixed(4)} under the floor ${floor}` },
    { name: 'ceiling', value: n.flip, limit: ceiling, verdict: n.flip <= ceiling ? 'PASS' : 'FAIL', why: `ceiling: pooled FLIP ${n.flip.toFixed(4)} past the ceiling ${ceiling}` },
  ];
}

function perceptualOf(n, p, baseline, reading) {
  const all = guardsOf(n, p, baseline);
  const failing = all.filter((g) => g.verdict === 'FAIL');
  const hard = failing.find((g) => g.name === 'ceiling' || g.name === 'silhouette_iou');
  const [verdict, reason] = !baseline ? (hard ? ['FAIL', hard.why] : ['BLOCKED', 'no_baseline']) : failing.length ? ['FAIL', failing[0].why] : ['PASS', null];
  return {
    verdict, reason, pooling: p.pooling ?? 'p95', flip: n.flip, gmsd: n.gmsd, delta_e: n.delta_e, crushed: n.crushed, iou: n.iou,
    ceiling: all.find((g) => g.name === 'ceiling').limit, iou_floor: all.find((g) => g.name === 'silhouette_iou').limit, baseline: baseline ?? null,
    guards: all.map(({ name, value, limit, verdict: v }) => ({ name, value, limit, verdict: v })), failed: failing.map((g) => g.name), reading,
  };
}

function reviewed(fixture, variant, perceptual, pictures, dir) {
  if (!lane.review?.length || !['PASS', 'FAIL'].includes(perceptual.verdict)) return null;
  const at = join(dir, 'review');
  rmSync(at, { recursive: true, force: true });
  mkdirSync(join(at, 'out'), { recursive: true });
  const numbers = { flip: perceptual.flip, gmsd: perceptual.gmsd, delta_e: perceptual.delta_e, crushed: perceptual.crushed, iou: perceptual.iou };
  writeFileSync(join(at, 'request.json'), `${JSON.stringify({ fixture: fixture.name, variant, verdict: perceptual.verdict, numbers, frames: pictures, out: join(at, 'out') }, null, 2)}\n`);
  const run = spawnSync(lane.review[0], [...lane.review.slice(1), join(at, 'request.json')], { cwd: root, encoding: 'utf8' });
  let r;
  try { r = JSON.parse(readFileSync(join(at, 'out', 'reading.json'), 'utf8')); } catch { return { says: null, observations: [], dropped: 0, error: `the model program wrote no reading.json, exit ${run.status}` }; }
  const said = Array.isArray(r.observations) ? r.observations : [];
  const kept = said.filter((o) => OBSERVATIONS.includes(o?.category));
  return { says: typeof r.says === 'string' ? r.says : null, observations: kept, dropped: said.length - kept.length };
}
const decidesByReading = (reading) => planted === 'review_decides' && /acceptable/i.test(reading?.says ?? '');

const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
function git(dir, args) {
  const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', env: gitEnv, maxBuffer: 2 ** 28 });
  return r.status === 0 ? r.stdout : null;
}
const baseSuite = (() => {
  if (!suitePath) return null;
  const dir = dirname(resolvePath(suitePath));
  if (git(dir, ['rev-parse', '--is-inside-work-tree'])?.trim() !== 'true') return null;
  const at = base ?? git(dir, ['merge-base', 'HEAD', 'origin/main'])?.trim() ?? (git(dir, ['rev-parse', '--verify', '--quiet', 'main^{commit}']) ? 'main' : null);
  if (!at) return null;
  const shown = git(dir, ['show', `${at}:${(git(dir, ['rev-parse', '--show-prefix']) ?? '').trim()}${basename(suitePath)}`]);
  try { return JSON.parse(shown ?? '{"fixtures":[]}'); } catch { return { fixtures: [] }; }
})();
function baselineOf(fixture, tool, own) {
  const here = fixture.perceptual?.baseline ?? null;
  if (!baseSuite) return here;
  const there = baseSuite.fixtures?.find((f) => f.name === fixture.name)?.perceptual?.baseline ?? null;
  if (own && JSON.stringify(canonical(here)) !== JSON.stringify(canonical(there))) {
    const hash = fixtureHash(fixture);
    ask(`oracle:baseline-move:${hash}`, tool, `this change moves ${fixture.name}'s baseline from the merge base's; decide it with node scripts/parity-suite.mjs baseline ${fixture.name} --via you`, fixture.name, { fixture_hash: hash, from: there, to: here });
  }
  return there;
}

const firstAsks = new WeakMap();
function perceptualRow(tool, fixture, doc, o, s, twin, dir) {
  const listed = (fixture.comparisons ?? []).filter((c) => c.pass !== 'final');
  const at = (c) => (BEFORE_FINAL.includes(c.pass) ? BEFORE_FINAL.indexOf(c.pass) : BEFORE_FINAL.length);
  const comparisons = compare({ ...fixture, comparisons: listed }, doc, o, s).map((c, i) => [c, i]).sort(([a, i], [b, j]) => at(a) - at(b) || i - j).map(([c]) => c);
  const qualifies = qualifiedName(tool, s);
  const final = finalJudged(fixture, dir, s, o, { oracle: tool, ours: 'ours' }, twin?.frame);
  if (final.blank) return { ...summary(s), verdict: 'BLOCKED', reason: final.blank, comparisons: [], first_differs: null, perceptual: null, qualifies };
  const differs = comparisons.find((c) => c.verdict === 'FAIL' && BEFORE_FINAL.includes(c.pass)) ?? null;
  const first_differs = differs?.pass ?? null;
  if (final.blocked) return { ...summary(s), verdict: 'BLOCKED', reason: final.blocked, comparisons, first_differs, perceptual: null, qualifies };
  const baseline = baselineOf(fixture, tool, !twin);
  const perceptual = perceptualOf(final.numbers, fixture.perceptual, baseline, false);
  const reading = reviewed(fixture, twin ? twin.name : 'own', perceptual, final.numbers.pictures, dir);
  if (reading) perceptual.reading = reading;
  const rest = comparisons.filter((c) => c !== differs);
  let [verdict, reason] = differs ? ['FAIL', `first_differs: ${first_differs}: ${differs.reason}`] : [worst([...rest.map((c) => c.verdict), perceptual.verdict]), null];
  if (!differs) reason = (perceptual.verdict === verdict ? perceptual.reason : rest.find((c) => c.verdict === verdict)?.reason) ?? null;
  if (s.verdict === 'INCONCLUSIVE') [verdict, reason] = ['INCONCLUSIVE', s.reason];
  if (decidesByReading(reading) && verdict === 'FAIL') {
    [verdict, reason] = ['PASS', null];
    Object.assign(perceptual, { verdict: 'PASS', reason: null });
  }
  const row = { ...summary(s), verdict, reason, comparisons, first_differs, perceptual, qualifies };
  const asksAlone = planted === 'asks_on_final_alone';
  const readyForBaseline = !baseline && !perceptual.failed.some((n) => n === 'ceiling' || n === 'silhouette_iou') && (asksAlone || (!differs && verdict === 'BLOCKED'));
  if (!twin && readyForBaseline) firstAsks.set(row, { numbers: { flip: perceptual.flip, gmsd: perceptual.gmsd, delta_e: perceptual.delta_e, crushed: perceptual.crushed }, pictures: final.numbers.pictures });
  return row;
}

function raiseFirstAsk(tool, fixture, row) {
  const pending = firstAsks.get(row);
  if (!pending) return;
  const hash = fixtureHash(fixture);
  const shows = storeFile(join('oracle-shows', hash, tool));
  rmSync(shows, { recursive: true, force: true });
  mkdirSync(shows, { recursive: true });
  for (const [, png] of Object.entries(pending.pictures)) cpSync(png, join(shows, basename(png)));
  const at = (name) => join(shows, basename(pending.pictures[name]));
  ask(`oracle:baseline:${hash}`, tool, `decide ${fixture.name}'s first baseline from its numbers and pictures with node scripts/parity-suite.mjs baseline ${fixture.name} --via you`, fixture.name,
    { fixture_hash: hash, numbers: pending.numbers, shows: { oracle: at('oracle'), ours: at('ours'), flip_map: at('flip_map') } });
}

function crossSide(name, argv, dir, docPath, fixture, variant) {
  if (!argv?.length) return blocked(`${name}_missing: the cross lane names no ${name} program`);
  return side(name, argv, dir, docPath, fixture, variant);
}

function evaluatedOf(here, there) {
  const named = (s) => (s.result?.evaluated ? join(s.out, s.result.evaluated) : null);
  const [a, b] = [named(here), named(there)];
  if (!a && !b) return null;
  const bytes = (f) => { try { return f && readFileSync(f); } catch { return null; } };
  const [x, y] = [bytes(a), bytes(b)];
  return { verdict: !x || !y ? 'BLOCKED' : x.equals(y) ? 'PASS' : 'FAIL', here: x ? bytesHash(x) : null, there: y ? bytesHash(y) : null };
}

function crossRun(fixture, twin) {
  const doc = documentOf(fixture);
  const dir = join(work, slug(fixture.name), twin ? `twin-${twin.name}` : 'own');
  const variant = twin ? twin.name : 'own';
  const here = crossSide('here', lane.ours, dir, written(join(dir, 'doc-here'), doc), fixture, variant);
  const there = crossSide('there', lane.there, dir, written(join(dir, 'doc-there'), twin?.path ? variantOf(doc, [[twin.path, twin.value]]) : doc), fixture, variant);
  const oracle = { here: summary(here), there: summary(there), evaluated: null, perceptual: null, fixture_hash: fixtureHash(fixture) };
  if (here.verdict !== 'PASS' || there.verdict !== 'PASS') {
    const failing = [here, there].find((x) => x.verdict !== 'PASS');
    return { verdict: failing.verdict, reason: failing.reason, reading: false, guards: [], oracle };
  }
  oracle.evaluated = evaluatedOf(here, there);
  const evaluatedFails = oracle.evaluated?.verdict === 'FAIL'
    ? { verdict: 'FAIL', reason: `evaluated_differs: ${fixture.name}: here ${oracle.evaluated.here} and there ${oracle.evaluated.there}`, reading: false } : null;
  const final = finalJudged(fixture, join(dir, 'cross'), here, there, { oracle: 'here', ours: 'there' }, twin?.frame);
  if (!final.numbers) return { ...(evaluatedFails ?? { verdict: 'BLOCKED', reason: final.blank ?? final.blocked, reading: false }), guards: [], oracle };
  const perceptual = perceptualOf(final.numbers, fixture.perceptual, null, true);
  const failed = (name) => perceptual.guards.find((g) => g.name === name).verdict === 'FAIL';
  const pixels = failed('ceiling') ? { verdict: 'FAIL', reason: `past_ceiling: ${fixture.name}: pooled FLIP ${perceptual.flip.toFixed(4)} past the ceiling ${perceptual.ceiling}`, reading: false }
    : failed('silhouette_iou') ? { verdict: 'FAIL', reason: `silhouette_iou: ${fixture.name}: IoU ${perceptual.iou.toFixed(4)} under the floor ${perceptual.iou_floor}`, reading: false }
      : oracle.evaluated?.verdict === 'BLOCKED' ? { verdict: 'BLOCKED', reason: `evaluated_missing: ${fixture.name}: one side named no evaluated file`, reading: false }
        : { verdict: 'INCONCLUSIVE', reason: 'reading: pixel numbers from a second machine', reading: true };
  Object.assign(perceptual, { verdict: pixels.verdict, reason: pixels.reason });
  const reading = reviewed(fixture, variant, perceptual, final.numbers.pictures, join(dir, 'cross'));
  if (reading) perceptual.reading = reading;
  oracle.perceptual = perceptual;
  const decided = decidesByReading(reading) && pixels.verdict === 'FAIL' && !evaluatedFails ? { verdict: 'PASS', reason: null, reading: false } : null;
  return { ...(evaluatedFails ?? decided ?? pixels), guards: perceptual.failed, oracle };
}

function probe(fixture, p, sideResult, translation) {
  const direct = frame(sideResult.out, sideResult.result.renderers?.offline, 'direct');
  const row = { name: p.name, light: p.light, distance: p.distance, expected: p.expected };
  if (!direct) return { ...row, verdict: 'BLOCKED', reason: 'no_frame: no direct pass' };
  const [x, y] = p.pixel;
  const at = (y * direct.width + x) * direct.channels;
  const values = direct.data.slice(at, at + Math.min(direct.channels, 3));
  const reading = values.reduce((a, b) => a + b, 0) / values.length;
  const off = Math.abs(reading - p.expected) / p.expected;
  const convention = translation?.lights?.find((l) => l.item === p.light)?.convention;
  if (off <= p.within) return { ...row, reading, verdict: 'PASS', reason: null };
  return { ...row, reading, verdict: 'FAIL', reason: `probe: ${p.light} at ${p.distance} m reads ${reading.toFixed(4)} lx, expected ${p.expected} lx${convention ? ` (convention ${convention})` : ''}` };
}

function translationFaults(fixture, doc, result) {
  const t = result.translation ?? {};
  if (result.stopped) return { verdict: 'BLOCKED', reason: `strict: ${result.stopped.item} ${result.stopped.field}`, stopped: result.stopped };
  const allowed = (item, field) => (fixture.allow ?? []).some((a) => a.item === item && a.field === field);
  for (const [item, fields] of Object.entries(t.items ?? {})) {
    for (const [field, how] of Object.entries(fields)) {
      if (how !== 'exact' && !allowed(item, field)) return { verdict: 'BLOCKED', reason: `strict: ${item} ${field}`, stopped: { item, field } };
    }
  }
  for (const [id, item] of Object.entries(doc.items ?? {})) {
    for (const key of Object.keys(item.params ?? {})) {
      if (t.items?.[id]?.[`params/${key}`] === undefined) return { verdict: 'FAIL', reason: `dropped: ${id} params/${key}` };
    }
    if (String(item.kind).startsWith('light.') && !(t.lights ?? []).some((l) => l.item === id)) return { verdict: 'FAIL', reason: `light_unstated: ${id}` };
  }
  return null;
}

function settingsFaults(fixture, result) {
  const renderers = result.renderers ?? {};
  const offline = renderers.offline ?? {};
  for (const [key, value] of Object.entries(fixture.settings ?? {})) {
    if (JSON.stringify(offline.effective?.[key]) !== JSON.stringify(value)) return `settings_differ: ${key} ran as ${JSON.stringify(offline.effective?.[key])}, asked ${JSON.stringify(value)}`;
  }
  for (const r of Object.values(renderers)) {
    if (r.time_limit !== null && r.time_limit !== undefined) return `time_limit_on: ${r.time_limit} s`;
    if (r.samples && r.samples.completed < r.samples.requested) return `samples_short: ${r.samples.completed}/${r.samples.requested}`;
  }
  if (renderers.realtime) {
    const keys = new Set([...Object.keys(offline.effective ?? {}), ...Object.keys(renderers.realtime.effective ?? {})]);
    for (const key of [...keys].sort()) {
      if (key !== 'samples' && JSON.stringify(offline.effective?.[key]) !== JSON.stringify(renderers.realtime.effective?.[key])) return `renderers_differ: ${key}`;
    }
  }
  return null;
}

const docs = new Map();
function documentOf(fixture) {
  if (!docs.has(fixture.name)) docs.set(fixture.name, JSON.parse(readFileSync(resolve(fixture.document), 'utf8')));
  return docs.get(fixture.name);
}
function written(dir, doc) {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, 'document.json');
  writeFileSync(path, `${JSON.stringify(doc, null, 2)}\n`);
  return path;
}

function toolSide(tool, dir, docPath, fixture, variant) {
  const entry = tools[tool];
  const path = entry ? resolve(entry.runner) : null;
  if (!path || !isRunner(path)) {
    ask(`oracle:${tool}:runner_missing`, tool, `install ${tool}'s private runner at ${entry?.runner ?? '(none configured)'}, kept outside the repo, with the tool it drives`, fixture.name);
    return blocked(`runner_missing: ${tool}'s private runner ${entry?.runner ?? '(none configured)'} isn't an executable file`);
  }
  const s = side(tool, [path], dir, docPath, fixture, variant);
  if (s.reason?.startsWith('tool_missing')) ask(`oracle:${tool}:tool_missing`, tool, `install the tool ${tool}'s runner drives: ${s.missing}`, fixture.name);
  return s;
}

function oursSide(dir, docPath, fixture, variant) {
  if (!lane.ours?.length) return blocked('ours_missing: the suite names no program that renders our side');
  const s = side('ours', lane.ours, dir, docPath, fixture, variant);
  if (s.reason?.startsWith('runner_missing')) return blocked(`ours_missing: ${s.reason}`);
  return s;
}

function judgeTool(tool, fixture, doc, s) {
  if (s.verdict !== 'PASS') return s;
  const t = translationFaults(fixture, doc, s.result) ?? translationFaults(fixture, doc, s.described);
  if (t?.stopped) ask(`oracle:${tool}:strict:${fixture.name}:${t.stopped.item}:${t.stopped.field}`, tool, `allow ${t.stopped.field} of ${t.stopped.item} in ${fixture.name}'s allow, or give ${tool}'s runner an exact translation of it`, fixture.name);
  if (t) return { ...s, ...t };
  const setting = settingsFaults(fixture, s.result);
  return setting ? { ...s, verdict: 'INCONCLUSIVE', reason: setting } : s;
}

const summary = (s) => ({ verdict: s.verdict, reason: s.reason ?? null, ...(s.key ? { key: s.key, cache: s.cache } : {}), ...(s.result ? { tool: s.result.tool ?? null, runner: s.result.runner ?? null, translation: s.result.translation ?? null } : {}) });
const qualifiedName = (tool, s) => `${tool}:${s.result?.tool?.name}@${s.result?.tool?.version}/${s.result?.runner?.version}`;

function lightRun(fixture, twin) {
  const doc = documentOf(fixture);
  const fixtureTools = fixture.tools ?? [];
  const perTool = Object.fromEntries(fixtureTools.map((t) => [t, { probes: [], verdicts: [], reasons: [] }]));
  const ours = { probes: [], verdicts: [] };
  for (const p of fixture.probes) {
    const dir = join(work, slug(fixture.name), twin ? `twin-${twin.name}` : 'own', p.name);
    const clean = variantOf(doc, Object.entries(p.set ?? {}));
    const cleanPath = written(join(dir, 'doc-ours'), clean);
    const o = oursSide(dir, cleanPath, fixture, p.name);
    if (o.verdict === 'PASS') ours.probes.push(probe(fixture, p, o, null));
    else ours.probes.push({ name: p.name, light: p.light, verdict: o.verdict, reason: o.reason });
    const theirsDoc = twin ? variantOf(clean, [[twin.path, twin.value]]) : clean;
    const theirsPath = written(join(dir, 'doc-tools'), theirsDoc);
    for (const tool of fixtureTools) {
      const s = judgeTool(tool, fixture, theirsDoc, toolSide(tool, dir, theirsPath, fixture, p.name));
      perTool[tool].side = s;
      if (s.verdict === 'PASS') {
        const row = probe(fixture, p, s, s.result.translation);
        perTool[tool].probes.push(row);
      } else {
        perTool[tool].probes.push({ name: p.name, light: p.light, verdict: s.verdict, reason: s.reason });
      }
    }
  }
  const toolRows = Object.fromEntries(Object.entries(perTool).map(([tool, r]) => {
    const verdict = worst(r.probes.map((p) => p.verdict));
    const first = r.probes.find((p) => p.verdict === verdict && p.reason);
    return [tool, { ...summary(r.side ?? {}), verdict, reason: first?.reason ?? null, probes: r.probes, qualifies: r.side?.result ? qualifiedName(tool, r.side) : null }];
  }));
  const oursVerdict = worst(ours.probes.map((p) => p.verdict));
  const toolsVerdict = worst(Object.values(toolRows).map((r) => r.verdict));
  const verdict = twin ? toolsVerdict : worst([oursVerdict, toolsVerdict]);
  const reasonRow = [...Object.values(toolRows).flatMap((r) => r.probes), ...(twin ? [] : ours.probes)].find((p) => p.verdict === verdict && p.reason);
  return { verdict, reason: reasonRow?.reason ?? null, oracle: { ours: { verdict: oursVerdict, probes: ours.probes }, tools: toolRows } };
}

const slug = (name) => name.replace(/[^\w.-]+/g, '_');

function comparisonRun(fixture, twin) {
  const doc = documentOf(fixture);
  const dir = join(work, slug(fixture.name), twin ? `twin-${twin.name}` : 'own');
  const oursDoc = twin?.path ? variantOf(doc, [[twin.path, twin.value]]) : doc;
  const o = oursSide(dir, written(join(dir, 'doc-ours'), oursDoc), fixture, twin ? twin.name : 'own');
  const cleanPath = written(join(dir, 'doc-tools'), doc);
  const toolRows = {};
  for (const tool of fixture.tools ?? []) {
    const s = judgeTool(tool, fixture, doc, toolSide(tool, dir, cleanPath, fixture, twin ? twin.name : 'own'));
    if (s.verdict !== 'PASS' && s.verdict !== 'INCONCLUSIVE') { toolRows[tool] = summary(s); continue; }
    if (o.verdict !== 'PASS') { toolRows[tool] = { ...summary(s), verdict: o.verdict, reason: o.reason }; continue; }
    if (fixture.perceptual) { toolRows[tool] = perceptualRow(tool, fixture, doc, o, s, twin, join(dir, 'final', slug(tool))); continue; }
    const comparisons = compare(fixture, doc, o, s);
    const verdict = s.verdict === 'INCONCLUSIVE' ? 'INCONCLUSIVE' : worst(comparisons.map((c) => c.verdict));
    const reason = s.verdict === 'INCONCLUSIVE' ? s.reason : comparisons.find((c) => c.verdict === verdict)?.reason ?? null;
    toolRows[tool] = { ...summary(s), verdict, reason, comparisons, qualifies: qualifiedName(tool, s) };
  }
  return { doc, ours: { ...summary(o) }, toolRows };
}

const qualified = load('oracle-qualified.json', {});
const lightFixtures = (tool) => suite.fixtures.filter((f) => f.lanes?.includes('oracle') && f.probes?.length && (f.tools ?? []).includes(tool));
function qualification(tool, name) {
  const needed = lightFixtures(tool).map((f) => f.name);
  const passed = needed.filter((f) => qualified[name]?.[f] === true);
  const kind = tools[tool]?.kind ?? 'outside';
  if (kind === 'reference' ? passed.length > 0 : needed.length > 0 && passed.length === needed.length) return null;
  const missing = needed.find((f) => !passed.includes(f));
  return missing ? `reading: ${tool} hasn't reproduced ${missing}` : `reading: no light fixture is flagged for ${tool}`;
}

const lightFirst = (i) => Number(!fixtures.get(requests[i].fixture)?.probes?.length);
const order = [...requests.keys()].sort((a, b) => lightFirst(a) - lightFirst(b) || a - b);
const answers = new Array(requests.length);
const lightResults = new Map();
let qualifiedThisRun = false;
const keptNumbers = load(`oracle-numbers-${commit}.json`, {});
for (const i of order) {
  const r = requests[i];
  const fixture = fixtures.get(r.fixture);
  if (!fixture?.document) { answers[i] = { verdict: 'BLOCKED', reason: 'the suite lists no oracle document for this fixture' }; continue; }
  const notSquare = squareFault(fixture);
  if (notSquare) { answers[i] = { verdict: 'INVALID', reason: notSquare, digest: sha256([r.twin?.name ?? null, 'INVALID', notSquare]) }; continue; }
  if (mode === 'cross') {
    const answer = fixture.perceptual ? crossRun(fixture, r.twin) : { verdict: 'BLOCKED', reason: 'not_perceptual: the cross lane compares only perceptual fixtures', reading: false, guards: [] };
    answers[i] = { ...answer, digest: sha256([r.twin?.name ?? null, answer.verdict, answer.reason]) };
    continue;
  }
  if (fixture.probes?.length) {
    const answer = lightRun(fixture, r.twin);
    (lightResults.get(fixture.name) ?? lightResults.set(fixture.name, {}).get(fixture.name))[r.twin ? `twin:${r.twin.name}` : 'own'] = answer;
    answers[i] = { ...answer, digest: sha256([r.twin?.name ?? null, answer.verdict, answer.reason]) };
    continue;
  }
  if (!qualifiedThisRun) {
    for (const [name, runs] of lightResults) {
      const f = fixtures.get(name);
      for (const tool of f.tools ?? []) {
        const own = runs.own?.oracle.tools[tool];
        const twinsFailed = f.twins.length > 0 && f.twins.every((t) => runs[`twin:${t.name}`]?.oracle.tools[tool]?.verdict === 'FAIL');
        if (own?.qualifies) (qualified[own.qualifies] ??= {})[name] = own.verdict === 'PASS' && twinsFailed;
      }
    }
    save('oracle-qualified.json', qualified);
    qualifiedThisRun = true;
  }
  const { ours, toolRows } = comparisonRun(fixture, r.twin);
  let reading = false;
  if (!r.twin && planted !== 'scores_without_light_fixtures') {
    for (const [tool, row] of Object.entries(toolRows)) {
      if (!row.comparisons || row.perceptual === null) continue;
      const gate = qualification(tool, row.qualifies);
      if (!gate) { raiseFirstAsk(tool, fixture, row); continue; }
      row.comparisons = row.comparisons.map((c) => (c.verdict === 'PASS' || c.verdict === 'FAIL' ? { ...c, verdict: 'INCONCLUSIVE', reason: gate, reading: true, measured: { verdict: c.verdict, reason: c.reason } } : c));
      const measured = row.perceptual && (row.verdict === 'BLOCKED' && row.reason === 'no_baseline');
      if (row.verdict === 'PASS' || row.verdict === 'FAIL' || measured) Object.assign(row, { verdict: 'INCONCLUSIVE', reason: gate });
      if (row.perceptual && typeof row.perceptual.reading !== 'object') row.perceptual.reading = true;
      row.reading = true;
    }
    reading = Object.values(toolRows).length > 0 && Object.values(toolRows).every((row) => row.reading);
  } else if (!r.twin) {
    for (const [tool, row] of Object.entries(toolRows)) raiseFirstAsk(tool, fixture, row);
  }
  const measuredRow = Object.values(toolRows).find((row) => row.perceptual);
  if (!r.twin && measuredRow) keptNumbers[fixture.name] = { fixture_hash: fixtureHash(fixture), flip: measuredRow.perceptual.flip, gmsd: measuredRow.perceptual.gmsd, delta_e: measuredRow.perceptual.delta_e };
  const verdict = worst([ours.verdict === 'PASS' ? 'PASS' : ours.verdict, ...Object.values(toolRows).map((row) => row.verdict)]);
  const reason = Object.values(toolRows).find((row) => row.verdict === verdict)?.reason ?? (ours.verdict === verdict ? ours.reason : null);
  const guards = (Object.values(toolRows).find((row) => row.verdict === verdict && row.perceptual) ?? measuredRow)?.perceptual?.failed ?? [];
  answers[i] = { verdict, reason, reading, digest: sha256([r.twin?.name ?? null, verdict, reason]), ...(fixture.perceptual ? { guards } : {}), oracle: { ours, tools: toolRows, ...(fixture.perceptual ? { fixture_hash: fixtureHash(fixture) } : {}) } };
}
if (commit && Object.keys(keptNumbers).length) save(`oracle-numbers-${commit}.json`, keptNumbers);

const kept = load('oracle-asks.json', {});
const fresh = [...raised.values()].filter((a) => !kept[a.id]);
for (const a of fresh) kept[a.id] = a;
for (const id of Object.keys(kept)) if (!seenAsks.has(id)) delete kept[id];
save('oracle-asks.json', kept);
for (const a of fresh) console.error(`BLOCKED parity oracle: ${a.fixtures.join(', ')}\n  Unblock: ${a.what}`);
rmSync(work, { recursive: true, force: true });
if (answers.length) answers[0] = { ...answers[0], asks: fresh };
process.stdout.write(answers.map((a) => `${JSON.stringify(a)}\n`).join(''));
