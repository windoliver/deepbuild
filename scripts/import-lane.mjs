import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, resolve as resolvePath } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const RANK = ['FAIL', 'INVALID', 'INCONCLUSIVE', 'BLOCKED', 'PASS'];
const NEAR = 1e-5;
const ON_GRID = 1e-6;
const COMPARED = 10;
const PER_ANIMATION = ['key_optimization', 'key_compression'];
const RUNNER = join(root, 'scripts', 'import-oracle', 'runner.gd');
const ASK = 'import:importer_missing';

const requests = readFileSync(0, 'utf8').split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line));
const { suite: suitePath, store, commit = null } = requests[0] ?? {};
const suite = suitePath ? JSON.parse(readFileSync(suitePath, 'utf8')) : { fixtures: [], lanes: {} };
const lane = suite.lanes?.import ?? {};
const fixtures = new Map(suite.fixtures.map((f) => [f.name, f]));

const canonical = (v) => (Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])])) : v);
const sha256 = (value) => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(canonical(value))).digest('hex');
const resolve = (path) => (path.startsWith('~/') ? join(homedir(), path.slice(2)) : isAbsolute(path) ? path : join(root, path));
const built = (name) => resolvePath(root, process.env.CARGO_TARGET_DIR ?? 'target', 'debug', name);
const worst = (verdicts) => RANK.find((v) => verdicts.includes(v)) ?? 'PASS';
const storeFile = (name) => join(store ?? join(homedir(), '.deepbuild', 'parity-suite'), name);
const load = (name, empty) => { try { return JSON.parse(readFileSync(storeFile(name), 'utf8')); } catch { return empty; } };
const save = (name, value) => { mkdirSync(dirname(storeFile(name)), { recursive: true }); writeFileSync(storeFile(name), `${JSON.stringify(value)}\n`); };
const off = (a, b) => Math.max(0, ...a.map((v, i) => Math.abs(v - (b?.[i] ?? Number.NaN))));
const near = (a, b) => off(a, b) <= NEAR;
const spread = (items, n) => (items.length <= n ? items : Array.from({ length: n }, (_, j) => items[Math.round((j * (items.length - 1)) / (n - 1))]));

function setAt(doc, pointer, value) {
  const keys = pointer.replace(/^\//, '').split('/').map((k) => k.replace(/~1/g, '/').replace(/~0/g, '~'));
  let at = doc;
  for (const k of keys.slice(0, -1)) at = at[k] ??= {};
  at[keys.at(-1)] = value;
  return doc;
}

function isExecutable(path) {
  try {
    if (!statSync(path).isFile()) return false;
    accessSync(path, constants.X_OK);
    return true;
  } catch { return false; }
}

function session(path, work) {
  const child = spawn(path, ['--headless', '--script', RUNNER, '--', work], { cwd: work, stdio: ['pipe', 'pipe', 'ignore'] });
  child.stdin.on('error', () => {});
  const waiting = [];
  let ended = false;
  createInterface({ input: child.stdout }).on('line', (line) => {
    let reply = null;
    try { reply = JSON.parse(line); } catch { return; }
    if (reply && typeof reply === 'object' && !Array.isArray(reply)) waiting.shift()?.(reply);
  });
  const stop = () => { ended = true; for (const answer of waiting.splice(0)) answer(null); };
  child.on('close', stop);
  child.on('error', stop);
  return {
    ask: (request) => new Promise((answer) => {
      if (ended) return answer(null);
      waiting.push(answer);
      child.stdin.write(`${JSON.stringify(request)}\n`);
    }),
    end: () => new Promise((done) => {
      if (ended) return done();
      child.on('close', done);
      child.stdin.end();
    }),
  };
}

function ours(calls) {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-import-'));
  try {
    const run = spawnSync(built('deep-show'), ['run'], { cwd: root, input: `${JSON.stringify({ evidence, calls })}\n`, encoding: 'utf8', maxBuffer: 2 ** 30 });
    return JSON.parse((run.stdout ?? '').split('\n')[0]).replies[0];
  } catch { return null; } finally { rmSync(evidence, { recursive: true, force: true }); }
}

function shapeOf(shape = {}) {
  const part = shape[shape.type] ?? {};
  return { kind: shape.type ?? null, ...(part.size ? { size: part.size } : {}), ...(part.radius !== undefined ? { radius: part.radius } : {}), ...(part.height !== undefined ? { height: part.height } : {}) };
}

function physicsOf(doc) {
  const nodes = doc.nodes ?? [];
  const parent = new Map();
  nodes.forEach((n, i) => (n.children ?? []).forEach((c) => parent.set(c, i)));
  const moving = (i) => Boolean(nodes[i]?.extensions?.OMI_physics_body?.motion);
  const underBody = (i) => { for (let p = parent.get(i); p !== undefined; p = parent.get(p)) if (moving(p)) return true; return false; };
  const library = doc.extensions?.OMI_physics_shape?.shapes ?? [];
  const bodies = [];
  const shapes = [];
  nodes.forEach((n, node) => {
    const body = n.extensions?.OMI_physics_body;
    if (!body) return;
    if (body.motion || !underBody(node)) bodies.push({ node, type: body.motion?.type ?? (body.trigger ? 'trigger' : 'static') });
    for (const part of [body.collider, body.trigger]) if (part?.shape !== undefined) shapes.push({ node, ...shapeOf(library[part.shape]) });
  });
  return { bodies, shapes };
}

const jointsOf = (skins) => [...new Set((skins ?? []).flatMap((s) => s.joints ?? []))];
const result = (name, verdict, reason = null) => ({ name, verdict, reason });

function counts(mine, theirs) {
  const pairs = [
    ['nodes', mine.nodes.length, theirs.nodes?.length],
    ['meshes', mine.meshes, theirs.meshes?.length],
    ['skins', mine.skins.length, theirs.skins?.length],
    ['joints', jointsOf(mine.skins).length, jointsOf(theirs.skins).length],
    ['animations', mine.animations.length, theirs.clips?.length],
    ['bodies', mine.bodies.length, theirs.bodies?.length],
    ['shapes', mine.shapes.length, theirs.shapes?.length],
  ];
  const wrong = pairs.find(([, a, b]) => a !== b);
  return wrong ? result('counts', 'FAIL', `counts: ${wrong[0]} ${wrong[2] ?? 'missing'} where ours has ${wrong[1]}`) : result('counts', 'PASS');
}

function hierarchy(mine, theirs) {
  const placed = new Map((theirs.nodes ?? []).map((n) => [n.node, n]));
  for (const n of mine.nodes) {
    const other = placed.get(n.node);
    if (!other) return result('hierarchy', 'FAIL', `hierarchy: node ${n.node} (${n.name}) is missing`);
    if ((other.parent ?? null) !== (n.parent ?? null)) return result('hierarchy', 'FAIL', `hierarchy: node ${n.node} (${n.name}) is under ${other.parent} where ours is under ${n.parent}`);
  }
  const skin = mine.skins.findIndex((s, i) => JSON.stringify(s.joints) !== JSON.stringify(theirs.skins?.[i]?.joints));
  return skin >= 0 ? result('hierarchy', 'FAIL', `hierarchy: skin ${skin} has joints ${JSON.stringify(theirs.skins?.[skin]?.joints ?? null)} where ours has ${JSON.stringify(mine.skins[skin].joints)}`) : result('hierarchy', 'PASS');
}

function bind(mine, theirs) {
  for (const [joint, world] of Object.entries(mine.bind)) {
    if (!near(world, theirs.bind?.[joint])) return result('bind', 'FAIL', `bind: joint ${joint} is off by ${off(world, theirs.bind?.[joint])}`);
  }
  return result('bind', 'PASS');
}

function physics(mine, theirs) {
  for (const b of mine.bodies) {
    const other = (theirs.bodies ?? []).find((o) => o.node === b.node);
    if (other?.type !== b.type) return result('physics', 'FAIL', `physics: the body on node ${b.node} is ${other?.type ?? 'missing'} where ours is ${b.type}`);
  }
  for (const s of mine.shapes) {
    const other = (theirs.shapes ?? []).find((o) => o.node === s.node && o.kind === s.kind);
    const sized = other && ['size', 'radius', 'height'].every((k) => (s[k] === undefined ? true : near([s[k]].flat(), [other[k]].flat())));
    if (!sized) return result('physics', 'FAIL', `physics: the ${s.kind} on node ${s.node} is ${other ? JSON.stringify(other) : 'missing'} where ours is ${JSON.stringify(s)}`);
  }
  return result('physics', 'PASS');
}

function clipRows(mine, theirs, settings, gltf) {
  const fps = settings.bake_fps;
  const rows = mine.animations.map(({ name, length }) => {
    const clip = (theirs.clips ?? []).find((c) => c.name === name);
    if (!clip) return { name, times: [], compared: [], verdict: 'FAIL', reason: `clips: the importer has no clip ${name}` };
    const row = { name, times: clip.times ?? [], compared: [], verdict: 'PASS', reason: null };
    const applied = theirs.applied?.animations?.[name] ?? {};
    const differ = PER_ANIMATION.find((k) => applied[k] !== settings[k]);
    if (differ) return { ...row, verdict: 'INCONCLUSIVE', reason: `settings_differ: ${differ}` };
    const grid = [];
    let offGrid = false;
    row.times.forEach((t, i) => {
      const k = Math.round(t * fps);
      if (Math.abs(t - k / fps) <= ON_GRID) grid.push({ k, i });
      else if (!(i === row.times.length - 1 && Math.abs(t - length) <= ON_GRID)) offGrid = true;
    });
    if (offGrid) return { ...row, verdict: 'INCONCLUSIVE', reason: `off_grid: ${name}` };
    const picked = spread(grid, COMPARED);
    return { ...row, picked, compared: picked.map(({ k }) => k / fps) };
  });
  const asked = rows.filter((r) => r.picked?.length);
  const at = asked.length ? ours([{ call: 'imported', file: gltf, times: Object.fromEntries(asked.map((r) => [r.name, r.compared])) }]) : { ok: true, clips: {} };
  return rows.map(({ picked, ...row }) => {
    if (!picked?.length) return row;
    if (!at?.ok) return { ...row, verdict: 'BLOCKED', reason: `ours_refused: ${at?.code ?? 'no reply'}` };
    const clip = (theirs.clips ?? []).find((c) => c.name === row.name);
    for (const [joint, worlds] of Object.entries(at.clips[row.name]?.worlds ?? {})) {
      for (const [j, { i }] of picked.entries()) {
        const d = off(worlds[j], clip.worlds?.[joint]?.[i]);
        if (!(d <= NEAR)) return { ...row, verdict: 'FAIL', reason: `clips: ${row.name} joint ${joint} at ${row.compared[j]} s is off by ${d}` };
      }
    }
    return row;
  });
}

function judge(fixture, doc, settings, theirs, gltf) {
  const read = ours([{ call: 'imported', file: gltf }]);
  if (!read?.ok) return { blocked: `ours_refused: ${read?.code ?? 'no reply'}` };
  const mine = { ...read, meshes: (doc.nodes ?? []).filter((n) => n.mesh !== undefined).length, ...physicsOf(doc) };
  const clips = (fixture.comparisons ?? []).includes('clips') ? clipRows(mine, theirs, settings, gltf) : [];
  const clipped = clips.find((c) => c.verdict === worst(clips.map((r) => r.verdict)));
  const all = {
    counts: () => counts(mine, theirs),
    hierarchy: () => hierarchy(mine, theirs),
    bind: () => bind(mine, theirs),
    clips: () => result('clips', clipped?.verdict ?? 'PASS', clipped?.reason ?? null),
    physics: () => physics(mine, theirs),
  };
  return { comparisons: (fixture.comparisons ?? []).map((name) => all[name]?.() ?? result(name, 'INVALID', `unknown_comparison: ${name}`)), clips };
}

const slug = (name) => name.replace(/[^A-Za-z0-9.-]+/g, '-');
const answers = [];
const listed = (fixture, verdict, reason) => (fixture?.comparisons ?? []).map((name) => result(name, verdict, reason));
const answer = (r, fixture, verdict, reason, oracle = {}) => {
  const comparisons = oracle.comparisons ?? listed(fixture, verdict, reason);
  return { verdict, reason, digest: sha256([r.twin?.name ?? null, verdict, reason]), comparisons, oracle: { importer: null, runner: null, key: null, cache: null, settings: null, applied: null, reply_sha256: null, evidence: null, clips: [], ...oracle, comparisons } };
};

const importerPath = lane.importer ? resolve(lane.importer) : null;
const raised = [];
async function run() {
  if (!importerPath || !isExecutable(importerPath)) {
    raised.push({ id: ASK, tool: 'import', what: `Link ${lane.importer ?? 'lanes.import.importer'} to the importer's executable in your own install; the lane never bundles or downloads one.`, fixtures: [...new Set(requests.map((r) => r.fixture))] });
    for (const r of requests) answers.push(answer(r, fixtures.get(r.fixture), 'BLOCKED', 'importer_missing'));
    return;
  }
  if (!existsSync(built('deep-show'))) {
    for (const r of requests) answers.push(answer(r, fixtures.get(r.fixture), 'BLOCKED', 'ours_missing'));
    return;
  }
  mkdirSync(storeFile('import-work'), { recursive: true });
  const work = mkdtempSync(join(storeFile('import-work'), 'run-'));
  const importer = session(importerPath, work);
  try {
    const described = await importer.ask({ op: 'describe' });
    if (!described?.importer) {
      for (const r of requests) answers.push(answer(r, fixtures.get(r.fixture), 'BLOCKED', `importer_failed: ${described?.error ?? 'no reply to describe'}`));
      return;
    }
    const known = load('import-options.json', {});
    const before = known[described.importer.name];
    const newOption = before ? (described.options ?? []).find((o) => !before.includes(o)) : null;
    known[described.importer.name] = described.options ?? [];
    save('import-options.json', known);
    for (const [index, r] of requests.entries()) answers.push(await fixtureRun(importer, described, newOption, work, index, r));
  } finally {
    await importer.end();
    rmSync(work, { recursive: true, force: true });
  }
}

async function fixtureRun(importer, described, newOption, work, index, r) {
  const fixture = fixtures.get(r.fixture);
  if (!fixture?.gltf) return answer(r, fixture, 'BLOCKED', 'no_gltf');
  const gltf = resolve(fixture.gltf);
  const sidecar = join(dirname(gltf), `${basename(gltf, extname(gltf))}.import.json`);
  if (!existsSync(gltf) || !existsSync(sidecar)) return answer(r, fixture, 'BLOCKED', `no_gltf: ${existsSync(gltf) ? 'the sidecar' : 'the glTF'} is missing`);
  const settings = JSON.parse(readFileSync(sidecar, 'utf8'));
  const source = readFileSync(gltf, 'utf8');
  const doc = JSON.parse(source);
  const given = r.twin ? JSON.stringify(Object.entries(r.twin.set ?? {}).reduce((d, [pointer, value]) => setAt(d, pointer, value), structuredClone(doc))) : source;
  const variant = r.twin?.name ?? 'own';
  const key = sha256({ importer: described.importer, runner: described.runner, settings, gltf: sha256(given) });
  const cached = storeFile(join('import-cache', `${key}.json`));
  let theirs = null;
  let cache = 'miss';
  if (existsSync(cached)) {
    theirs = JSON.parse(readFileSync(cached, 'utf8'));
    cache = 'hit';
  } else {
    const folder = join(work, String(index));
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'scene.gltf'), given);
    await importer.ask({ op: 'reset' });
    theirs = await importer.ask({ op: 'import', fixture: fixture.name, variant, gltf: join(folder, 'scene.gltf'), settings });
    if (!theirs || theirs.error) return answer(r, fixture, 'BLOCKED', `importer_failed: ${theirs?.error ?? 'the importer stopped'}`, { importer: described.importer, runner: described.runner, key, cache, settings });
    save(join('import-cache', `${key}.json`), theirs);
  }
  const evidence = storeFile(join('import-evidence', commit ?? 'none', `${slug(fixture.name)}--${slug(variant)}.json`));
  save(join('import-evidence', commit ?? 'none', `${slug(fixture.name)}--${slug(variant)}.json`), theirs);
  const oracle = { importer: described.importer, runner: described.runner, key, cache, settings, applied: theirs.applied ?? null, reply_sha256: sha256(theirs), evidence };
  const globalDiffer = Object.keys(settings).filter((k) => !PER_ANIMATION.includes(k)).find((k) => theirs.applied?.[k] !== settings[k]);
  const held = globalDiffer ? `settings_differ: ${globalDiffer}` : newOption ? `new_option: ${newOption}` : null;
  if (held) return answer(r, fixture, 'INCONCLUSIVE', held, oracle);
  const judged = judge(fixture, doc, settings, theirs, gltf);
  if (judged.blocked) return answer(r, fixture, 'BLOCKED', judged.blocked, oracle);
  const verdict = worst(judged.comparisons.map((c) => c.verdict));
  const reason = judged.comparisons.find((c) => c.verdict === verdict)?.reason ?? null;
  return answer(r, fixture, verdict, reason, { ...oracle, comparisons: judged.comparisons, clips: judged.clips });
}

await run();
const kept = load('import-asks.json', {});
const fresh = raised.filter((a) => !kept[a.id]);
for (const a of fresh) kept[a.id] = a;
for (const id of Object.keys(kept)) if (!raised.some((a) => a.id === id)) delete kept[id];
save('import-asks.json', kept);
for (const a of fresh) console.error(`BLOCKED parity import: ${a.fixtures.join(', ')}\n  Unblock: ${a.what}`);
if (answers.length) answers[0] = { ...answers[0], asks: fresh };
process.stdout.write(answers.map((a) => `${JSON.stringify(a)}\n`).join(''));
