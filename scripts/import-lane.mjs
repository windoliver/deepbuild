import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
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
const PIVOT = 1e-4;
const TRAVEL = 1e-4;
const SHOWN = '01JB0000000000000000000001';
const PEER = { pid: 3002, start: 3_000 };
const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];
const IMPORTED_BODY = { character: 'kinematic' };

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

function unpacked(glb) {
  const length = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + length).toString('utf8'));
  const bin = 20 + length;
  if (json.buffers?.[0] && json.buffers[0].uri === undefined && bin + 8 <= glb.length) {
    json.buffers[0].uri = `data:application/octet-stream;base64,${glb.subarray(bin + 8, bin + 8 + json.buffers[0].byteLength).toString('base64')}`;
  }
  return json;
}

function exported(fixture, planted, folder) {
  const evidence = join(folder, 'evidence');
  mkdirSync(evidence, { recursive: true });
  for (const [sha, path] of Object.entries(fixture.assets ?? {})) {
    mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
    copyFileSync(resolve(path), join(evidence, sha.slice(0, 2), sha.slice(2)));
  }
  const { profile, gltf = {} } = fixture.export ?? {};
  const file = join(folder, `${profile}.glb`);
  const calls = [
    { call: 'deep show', peer: PEER, doc: SHOWN, document: JSON.parse(readFileSync(resolve(fixture.document), 'utf8')) },
    { call: 'export', doc: SHOWN, out: join(folder, 'plain.glb'), video: { codec: 'gltf' }, range: { still: { t: 0 } }, gltf: { ...gltf, outputs: { [profile]: { profile, file } } } },
  ];
  const scenario = { evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [SHOWN]: { panel: 'main' } }, ...(planted ? { planted } : {}), calls };
  const run = spawnSync(built('deep-show'), ['run'], { cwd: root, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 2 ** 30 });
  let replies = [];
  try { replies = JSON.parse((run.stdout ?? '').split('\n')[0]).replies ?? []; } catch { replies = []; }
  const [shown, wrote] = replies;
  if (shown?.outcome !== 'presented') return { blocked: `ours_refused: the document isn't presented (${shown?.code ?? 'no reply'})` };
  if (wrote?.outcome !== 'exported' || !existsSync(file)) return { blocked: `ours_refused: export ${wrote?.code ?? 'no reply'}${wrote?.why ? `: ${wrote.why}` : ''}` };
  return { glb: file, text: JSON.stringify(unpacked(readFileSync(file))), receipt: wrote.receipt?.outputs?.[profile] ?? null };
}

const ownExports = new Map();
function documentSource(fixture, twin, work, index) {
  if (!ownExports.has(fixture.name)) ownExports.set(fixture.name, exported(fixture, null, join(work, `export-${index}`)));
  const own = ownExports.get(fixture.name);
  if (own.blocked) return own;
  const given = twin?.planted ? exported(fixture, twin.planted, join(work, `export-${index}-${twin.planted}`)) : own;
  if (given.blocked) return given;
  const document = resolve(fixture.document);
  const sidecar = join(dirname(document), `${basename(document, extname(document))}.import.json`);
  if (!existsSync(sidecar)) return { blocked: 'no_gltf: the sidecar is missing' };
  return {
    gltf: own.glb, source: given.text, truth: own.text, settings: JSON.parse(readFileSync(sidecar, 'utf8')),
    document: JSON.parse(readFileSync(document, 'utf8')), receipt: own.receipt,
  };
}

function gltfSource(fixture) {
  if (!fixture?.gltf) return { blocked: 'no_gltf' };
  const gltf = resolve(fixture.gltf);
  const sidecar = join(dirname(gltf), `${basename(gltf, extname(gltf))}.import.json`);
  if (!existsSync(gltf) || !existsSync(sidecar)) return { blocked: `no_gltf: ${existsSync(gltf) ? 'the sidecar' : 'the glTF'} is missing` };
  const source = readFileSync(gltf, 'utf8');
  return { gltf, source, truth: source, settings: JSON.parse(readFileSync(sidecar, 'utf8')) };
}

const ofItem = (name, id) => name === id || (typeof name === 'string' && name.startsWith(id) && '#_-.'.includes(name[id.length]));
const nodeOf = (names, candidates, id) => candidates.find((n) => names[n] === id) ?? candidates.find((n) => ofItem(names[n], id));
const apart = (a, b) => Math.hypot(...[0, 1, 2].map((k) => (a?.[k] ?? Number.NaN) - (b?.[k] ?? Number.NaN)));

function inImporterTerms(shape = {}) {
  if (shape.kind === 'box') return { kind: 'box', size: (shape.half ?? []).map((h) => 2 * h) };
  if (shape.kind === 'sphere') return { kind: 'sphere', radius: shape.radius };
  if (shape.kind === 'capsule') return { kind: 'capsule', radius: shape.radius, height: 2 * (shape.half_height + shape.radius) };
  if (shape.kind === 'cylinder') return { kind: 'cylinder', radius: shape.radius, height: 2 * shape.half_height };
  return { kind: shape.kind ?? null };
}

function sameShape(want, got) {
  return got.kind === want.kind && ['size', 'radius', 'height'].every((k) => (want[k] === undefined ? true : near([want[k]].flat(), [got[k]].flat())));
}

function hierarchyOf(file, theirs) {
  const parents = new Map([...(file ?? []).flatMap((n, i) => (n.children ?? []).map((c) => [c, i])), ...(theirs.nodes ?? []).map((n) => [n.node, n.parent])]);
  return (at) => {
    const chain = [];
    for (let p = parents.get(at); typeof p === 'number'; p = parents.get(p)) chain.push(p);
    return chain;
  };
}

function worldPhysics({ document, world, names, file }, theirs) {
  const own = document.worlds?.[world];
  if (!own) return result('physics', 'INVALID', `physics: the document has no world ${world}`);
  const bodies = Object.entries(own.bodies ?? {});
  const shapes = bodies.flatMap(([, b]) => b.shapes ?? []);
  if (bodies.length !== (theirs.bodies ?? []).length) return result('physics', 'FAIL', `physics: the import has ${theirs.bodies?.length ?? 0} bodies where the world ${world} has ${bodies.length}`);
  if (shapes.length !== (theirs.shapes ?? []).length) return result('physics', 'FAIL', `physics: the import has ${theirs.shapes?.length ?? 0} shapes where the world ${world} has ${shapes.length}`);
  const above = hierarchyOf(file, theirs);
  for (const [id, body] of bodies) {
    const node = nodeOf(names, (theirs.bodies ?? []).map((b) => b.node), id);
    const type = (theirs.bodies ?? []).find((b) => b.node === node)?.type ?? 'missing';
    const want = IMPORTED_BODY[body.kind] ?? body.kind;
    if (type !== want) return result('physics', 'FAIL', `physics: the body ${id} imports as ${type} where the document's is ${want}`);
    const left = (theirs.shapes ?? []).filter((s) => s.node === node || above(s.node).includes(node));
    for (const use of body.shapes ?? []) {
      const shape = inImporterTerms(own.shapes?.[use.shape]);
      const at = left.findIndex((s) => sameShape(shape, s));
      if (at < 0) return result('physics', 'FAIL', `physics: the ${shape.kind} of ${id} imports as ${JSON.stringify(left.map(({ kind, size, radius, height }) => ({ kind, size, radius, height })))} where the document's is ${JSON.stringify(shape)}`);
      left.splice(at, 1);
    }
  }
  return result('physics', 'PASS');
}

function collision({ document, world, names, file }, theirs) {
  const own = document.worlds?.[world];
  if (!own) return result('collision', 'INVALID', `collision: the document has no world ${world}`);
  const above = hierarchyOf(file, theirs);
  const origins = new Map((theirs.nodes ?? []).map((n) => [n.node, n.origin]));
  for (const [id, body] of Object.entries(own.bodies ?? {}).filter(([id]) => document.items?.[id])) {
    const render = nodeOf(names, theirs.meshes ?? [], id);
    if (render === undefined) return result('collision', 'FAIL', `collision: ${id} imports no render mesh`);
    const bound = (theirs.shapes ?? []).filter((s) => s.node === render || above(render).includes(s.node) || above(s.node).includes(render));
    if (bound.length !== 1) return result('collision', 'FAIL', `collision: ${names[render]} of ${id} has ${bound.length} collision shapes bound to it`);
    const [shape] = bound;
    const at = names[shape.node] ?? id;
    if (shape.material !== null && shape.material !== undefined) return result('collision', 'FAIL', `collision: ${at} of ${id} carries the material ${shape.material}`);
    const pivot = apart(shape.origin, origins.get(render));
    if (!(pivot <= PIVOT)) return result('collision', 'FAIL', `collision: ${at} of ${id} sits ${pivot} m from its render mesh's pivot`);
    const pose = apart(shape.origin, body.pose?.pos ?? [0, 0, 0]);
    if (!(pose <= PIVOT)) return result('collision', 'FAIL', `collision: ${at} of ${id} sits ${pose} m from its body's pose`);
  }
  return result('collision', 'PASS');
}

function levels({ receipt, names }, theirs) {
  const listed = Object.entries(receipt?.lods ?? {});
  if (!listed.length) return result('lods', 'INVALID', 'lods: the receipt lists no levels');
  for (const [item, triangles] of listed) {
    const groups = (theirs.lods ?? []).filter((g) => ofItem(names[g.node], item));
    if (groups.length !== 1) return result('lods', 'FAIL', `lods: ${item} imports as ${groups.length} level groups`);
    if (JSON.stringify(groups[0].triangles) !== JSON.stringify(triangles)) return result('lods', 'FAIL', `lods: ${item}'s levels import with ${JSON.stringify(groups[0].triangles)} triangles where the receipt has ${JSON.stringify(triangles)}`);
  }
  return result('lods', 'PASS');
}

function rootMotion({ clips }, theirs) {
  const inPlace = Object.entries(clips ?? {}).filter(([, c]) => c?.root_motion === 'in_place').map(([name]) => name);
  if (!inPlace.length) return result('root_motion', 'INVALID', 'root_motion: no clip is exported in_place');
  for (const name of inPlace) {
    const clip = (theirs.clips ?? []).find((c) => c.name === name);
    const worlds = Object.entries(clip?.worlds ?? {});
    if (!clip || !worlds.length || (clip.times ?? []).length < 2) return result('root_motion', 'FAIL', `root_motion: the importer has no keyed joints for ${name}`);
    for (const [joint, at] of worlds) {
      const [first, last] = [at[0], at.at(-1)];
      const travel = Math.hypot(last[12] - first[12], last[14] - first[14]);
      if (!(travel < TRAVEL)) return result('root_motion', 'FAIL', `root_motion: ${name} joint ${joint} travels ${travel} m in the ground plane`);
    }
  }
  return result('root_motion', 'PASS');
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

function judge(fixture, from, given, settings, theirs) {
  const { gltf } = from;
  const doc = JSON.parse(from.truth);
  const read = ours([{ call: 'imported', file: gltf }]);
  if (!read?.ok) return { blocked: `ours_refused: ${read?.code ?? 'no reply'}` };
  const mine = { ...read, meshes: (doc.nodes ?? []).filter((n) => n.mesh !== undefined).length, ...physicsOf(doc) };
  const sourced = { document: from.document, world: fixture.export?.gltf?.collision?.from, clips: fixture.export?.gltf?.clips, receipt: from.receipt, file: given.nodes, names: (given.nodes ?? []).map((n) => n.name) };
  const fromDocument = from.document ? {
    physics: () => worldPhysics(sourced, theirs),
    collision: () => collision(sourced, theirs),
    lods: () => levels(sourced, theirs),
    root_motion: () => rootMotion(sourced, theirs),
  } : {};
  const clips = (fixture.comparisons ?? []).includes('clips') ? clipRows(mine, theirs, settings, gltf) : [];
  const clipped = clips.find((c) => c.verdict === worst(clips.map((r) => r.verdict)));
  const all = {
    counts: () => counts(mine, theirs),
    hierarchy: () => hierarchy(mine, theirs),
    bind: () => bind(mine, theirs),
    clips: () => result('clips', clipped?.verdict ?? 'PASS', clipped?.reason ?? null),
    physics: () => physics(mine, theirs),
    ...fromDocument,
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
  const from = fixture?.document ? documentSource(fixture, r.twin, work, index) : gltfSource(fixture);
  if (from.blocked) return answer(r, fixture, 'BLOCKED', from.blocked);
  const { settings, source } = from;
  const given = r.twin ? JSON.stringify(Object.entries(r.twin.set ?? {}).reduce((d, [pointer, value]) => setAt(d, pointer, value), JSON.parse(source))) : source;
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
  const judged = judge(fixture, from, JSON.parse(given), settings, theirs);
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
