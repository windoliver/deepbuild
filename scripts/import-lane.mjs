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
const ENGINE = 'profile.engine@1';
const LANE_PROFILE = 'godot';
const RUNNER_ASK = 'import:private_runner_missing';
const TOOL_ASK = 'import:tool_missing';
const STARTS_WITHIN = 60_000;
const ANSWERS_WITHIN = 120_000;
const EXITS_WITHIN = 10_000;
const UNIT = { m: 1, cm: 100, mm: 1000 };
const LOOPS = /[-_](loop|cycle)$/i;
const LEVEL = /^(.+)_LOD(\d+)$/;
const ERROR_LINE = /Error|ERROR|Traceback/;
const HEIGHT = 1e-4;
const FRONT_DEG = 0.1;
const SOCKET_DEG = 0.01;

const requests = readFileSync(0, 'utf8').split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line));
const { suite: suitePath, store, commit = null, manifest = null } = requests[0] ?? {};
const { path: runnerPath = '~/.deepbuild/private-runner', env: runnerEnv = 'DEEP_PRIVATE_RUNNER' } = manifest ? JSON.parse(readFileSync(manifest, 'utf8')).runners?.private ?? {} : {};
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
const home = (path) => path.split(homedir()).join('~');
const isGlb = (bytes) => bytes.length >= 20 && bytes.readUInt32LE(0) === 0x46546c67;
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

function closePipes(child) {
  for (const pipe of child.stdio) pipe?.destroy();
}

function exited(child, tell) {
  return new Promise((done) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      closePipes(child);
    }, EXITS_WITHIN);
    child.on('close', () => { clearTimeout(timer); done(); });
    tell();
  });
}

function session(path, work) {
  const child = spawn(path, ['--headless', '--script', RUNNER, '--', work], { cwd: work, stdio: ['pipe', 'pipe', 'ignore'] });
  child.stdin.on('error', () => {});
  const waiting = [];
  let ended = false;
  let silent = null;
  const settle = (asked, reply) => { clearTimeout(asked.timer); asked.answer(reply); };
  createInterface({ input: child.stdout }).on('line', (line) => {
    let reply = null;
    try { reply = JSON.parse(line); } catch { return; }
    if (reply && typeof reply === 'object' && !Array.isArray(reply) && waiting.length) settle(waiting.shift(), reply);
  });
  const stop = () => { ended = true; for (const asked of waiting.splice(0)) settle(asked, silent && { error: silent }); };
  child.on('close', stop);
  child.on('error', stop);
  return {
    ask: (request) => new Promise((answer) => {
      if (ended) return answer(silent && { error: silent });
      const timer = setTimeout(() => {
        silent = `${home(path)} didn't answer ${request.op} within ${ANSWERS_WITHIN / 1000} s, so the lane ended it`;
        child.kill('SIGKILL');
        closePipes(child);
      }, ANSWERS_WITHIN);
      waiting.push({ answer, timer });
      child.stdin.write(`${JSON.stringify(request)}\n`);
    }),
    end: () => (ended ? Promise.resolve() : exited(child, () => child.stdin.end())),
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
    const held = n.extras?.collision ?? {};
    if (held.body !== undefined) bodies.push({ node, type: held.body });
    if (held.shape) shapes.push({ node, ...shapeOf(held.shape) });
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
  const file = join(folder, fixture.gltf ? basename(fixture.gltf) : `${profile}.glb`);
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
  return {
    gltf: own.glb, bytes: readFileSync(given.glb), source: given.text, truth: own.text, sidecar: sidecarOf(document),
    document: JSON.parse(readFileSync(document, 'utf8')), receipt: own.receipt,
  };
}

function sidecarOf(path) {
  const sidecar = join(dirname(path), `${basename(path, extname(path))}.import.json`);
  return existsSync(sidecar) ? JSON.parse(readFileSync(sidecar, 'utf8')) : null;
}

function gltfSource(fixture) {
  if (!fixture?.gltf) return { blocked: 'no_gltf' };
  const gltf = resolve(fixture.gltf);
  if (!existsSync(gltf)) return { blocked: 'no_gltf: the glTF is missing' };
  const bytes = readFileSync(gltf);
  const source = isGlb(bytes) ? JSON.stringify(unpacked(bytes)) : bytes.toString('utf8');
  return { gltf, bytes, source, truth: source, sidecar: sidecarOf(gltf) };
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
  if (!bodies.length) return result('physics', 'INVALID', `physics: the world ${world} has no body`);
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
  const held = Object.entries(own.bodies ?? {}).filter(([id]) => document.items?.[id]);
  if (!held.length) return result('collision', 'INVALID', `collision: no body of the world ${world} is an item's`);
  for (const [id, body] of held) {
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

const clipNamed = (clips, name) => (clips ?? []).find((c) => c.name === name) ?? (clips ?? []).find((c) => c.name === name.replace(LOOPS, ''));

function trianglesOf(file, mesh) {
  return (file.meshes?.[mesh]?.primitives ?? []).reduce((sum, p) => {
    const count = file.accessors?.[p.indices ?? p.attributes?.POSITION]?.count ?? 0;
    const mode = p.mode ?? 4;
    return sum + (mode === 4 ? Math.floor(count / 3) : mode === 5 || mode === 6 ? Math.max(0, count - 2) : 0);
  }, 0);
}

function fileLevels({ given }, theirs) {
  const nodes = given.nodes ?? [];
  const parents = new Map(nodes.flatMap((n, i) => (n.children ?? []).map((c) => [c, i])));
  const groups = new Map();
  for (const [node, n] of nodes.entries()) {
    const level = LEVEL.exec(n.name ?? '');
    if (!level) continue;
    if (n.mesh === undefined) return result('lods', 'FAIL', `lods: ${n.name} draws no mesh, so no importer reads it as a level`);
    const key = `${parents.get(node) ?? ''}/${level[1]}`;
    groups.set(key, [...(groups.get(key) ?? []), { k: Number(level[2]), node, triangles: trianglesOf(given, n.mesh) }]);
  }
  if (!groups.size) return result('lods', 'INVALID', 'lods: the file names no _LOD levels');
  for (const levels of groups.values()) {
    levels.sort((a, b) => a.k - b.k);
    const want = levels.map((l) => l.triangles);
    const name = nodes[levels[0].node].name;
    const group = (theirs.lods ?? []).find((g) => g.node === levels[0].node);
    if (!group) return result('lods', 'FAIL', `lods: ${name} imports in no level group`);
    if (JSON.stringify(group.triangles) !== JSON.stringify(want)) return result('lods', 'FAIL', `lods: ${name}'s levels import with ${JSON.stringify(group.triangles)} triangles where the file has ${JSON.stringify(want)}`);
  }
  return result('lods', 'PASS');
}

function materials({ given }, theirs) {
  const drawn = [...new Set((given.meshes ?? []).flatMap((m) => (m.primitives ?? []).map((p) => p.material)).filter((i) => i !== undefined))];
  const want = drawn.map((i) => given.materials?.[i]?.name ?? '').sort();
  if (!want.length) return result('materials', 'INVALID', 'materials: the file draws with no material');
  if (!Array.isArray(theirs.materials)) return result('materials', 'INVALID', 'materials: the importer\'s reply lists no materials');
  const got = [...theirs.materials].sort();
  if (JSON.stringify(got) !== JSON.stringify(want)) return result('materials', 'FAIL', `materials: the import makes ${JSON.stringify(got)} where the file draws with ${JSON.stringify(want)}`);
  return result('materials', 'PASS');
}

function log(theirs) {
  if (typeof theirs.log !== 'string') return result('log', 'INVALID', 'log: the importer\'s reply holds no log');
  const line = theirs.log.split(/\r?\n/).find((l) => ERROR_LINE.test(l));
  return line ? result('log', 'FAIL', `log: the importer says ${line.trim().slice(0, 300)}`) : result('log', 'PASS');
}

function loop({ given }, theirs) {
  const looping = (given.animations ?? []).map((a) => a.name ?? '').filter((name) => LOOPS.test(name));
  if (!looping.length) return result('loop', 'INVALID', 'loop: the file names no clip with a loop suffix');
  for (const name of looping) {
    const clip = clipNamed(theirs.clips, name);
    if (!clip) return result('loop', 'FAIL', `loop: the importer has no clip ${name}`);
    if (clip.loop !== true) return result('loop', 'FAIL', `loop: ${clip.name} imports with loop ${clip.loop ?? 'missing'}`);
  }
  return result('loop', 'PASS');
}

const axisOf = (word) => [0, 1, 2].map((k) => (k === 'XYZ'.indexOf(word.at(-1)) ? (word.startsWith('-') ? -1 : 1) : 0));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const turned = (m, v) => [0, 1, 2].map((k) => m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2]);
const degrees = (sine, cosine) => (Math.atan2(sine, cosine) * 180) / Math.PI;
const degreesApart = (a, b) => degrees(Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]), dot(a, b));

function upright([x, y, z], [ux, uy, uz]) {
  if (uy !== 0) return uy > 0 ? [x, y, z] : [x, -y, -z];
  const along = ux * z - uz * x;
  return [-ux * y - uz * along, ux * x + uz * z, -uz * y + ux * along];
}

function frameOf(profile) {
  const forward = upright(axisOf(profile.front), axisOf(profile.up));
  const scale = UNIT[profile.units];
  return { forward, scale, place: ([x, y, z]) => [x * forward[2] + z * forward[0], y, z * forward[2] - x * forward[0]].map((v) => v * scale) };
}

function turnOff(world, turn) {
  const columns = [0, 4, 8].map((at) => {
    const c = world.slice(at, at + 3);
    return c.map((v) => v / Math.hypot(...c));
  });
  const t = (turn * Math.PI) / 180;
  const want = [[Math.cos(t), 0, -Math.sin(t)], [0, 1, 0], [Math.sin(t), 0, Math.cos(t)]];
  const q = want.map((e) => columns.map((r) => dot(e, r)));
  return degrees(Math.hypot(q[2][1] - q[1][2], q[0][2] - q[2][0], q[1][0] - q[0][1]) / 2, (q[0][0] + q[1][1] + q[2][2] - 1) / 2);
}

function placed({ given, expect, profile }, theirs, comparison) {
  if (!expect?.item || !profile?.up || !profile?.front || !UNIT[profile?.units]) return { judged: result(comparison, 'INVALID', `${comparison}: the fixture expects no item, or its profile states no up, front or units`) };
  const node = nodeOf((given.nodes ?? []).map((n) => n.name), (given.nodes ?? []).map((_, i) => i), expect.item);
  const row = (theirs.nodes ?? []).find((n) => n.node === node);
  if (!row) return { judged: result(comparison, 'FAIL', `${comparison}: ${expect.item} isn't in the import`) };
  return { node, row, frame: frameOf(profile) };
}

function units(sourced, theirs) {
  const { judged, node, frame } = placed(sourced, theirs, 'units');
  if (judged) return judged;
  const { given, expect, profile, profileName } = sourced;
  const under = [node];
  for (const at of under) under.push(...(given.nodes[at].children ?? []));
  const drawn = under.map((i) => (theirs.nodes ?? []).find((n) => n.node === i)?.bounds).filter(Boolean);
  if (!drawn.length) return result('units', 'INCONCLUSIVE', `units: the importer's reply holds no bounds for ${expect.item}`);
  const height = Math.max(...drawn.map((b) => b.max[1])) - Math.min(...drawn.map((b) => b.min[1]));
  const want = expect.height_m * frame.scale;
  if (!(Math.abs(height - want) <= HEIGHT * want)) return result('units', 'FAIL', `units: ${expect.item}'s height imports as ${height} in ${profileName}, where ${expect.height_m} m is ${want} ${profile.units}`, { height });
  return result('units', 'PASS', null, { height });
}

function front(sourced, theirs) {
  const { judged, row, frame } = placed(sourced, theirs, 'front');
  if (judged) return judged;
  const { expect, profile, profileName } = sourced;
  if (!Array.isArray(row.world)) return result('front', 'INCONCLUSIVE', `front: the importer's reply holds no world for ${expect.item}`);
  const angle_deg = degreesApart(turned(row.world, expect.front), frame.forward);
  if (!(angle_deg <= FRONT_DEG)) return result('front', 'FAIL', `front: ${expect.item}'s front imports ${angle_deg}° from ${profileName}'s forward axis ${profile.front}`, { angle_deg });
  return result('front', 'PASS', null, { angle_deg });
}

function pivot(sourced, theirs) {
  const { judged, row, frame } = placed(sourced, theirs, 'pivot');
  if (judged) return judged;
  const { expect } = sourced;
  const offset_m = apart(row.origin, frame.place(expect.pivot_m)) / frame.scale;
  if (!(offset_m <= PIVOT)) return result('pivot', 'FAIL', `pivot: ${expect.item}'s origin imports ${offset_m} m from its declared pivot`, { offset_m });
  return result('pivot', 'PASS', null, { offset_m });
}

function sockets(sourced, theirs) {
  const { judged, frame } = placed(sourced, theirs, 'sockets');
  if (judged) return judged;
  const { given, expect, profile } = sourced;
  const asked = Object.entries(expect.sockets ?? {});
  if (!asked.length) return result('sockets', 'INVALID', 'sockets: the fixture expects no socket');
  let measured = null;
  for (const [name, want] of asked) {
    const node = (given.nodes ?? []).findIndex((n) => n.name === name || n.name?.endsWith(`#${name}`));
    const row = (theirs.nodes ?? []).find((n) => n.node === node);
    if (!row) return result('sockets', 'FAIL', `sockets: ${name} isn't in the import`, { form: null });
    const form = (theirs.meshes ?? []).includes(node) ? null : 'empty_nodes';
    if (!Array.isArray(row.world)) return result('sockets', 'INCONCLUSIVE', `sockets: the importer's reply holds no world for ${name}`, { form });
    measured = { form, offset_m: apart(row.origin, frame.place(want.pos_m)) / frame.scale, angle_deg: turnOff(row.world, want.turn_deg) };
    if (form !== profile.sockets || !(measured.offset_m <= PIVOT) || !(measured.angle_deg <= SOCKET_DEG)) return result('sockets', 'FAIL', `sockets: ${name} imports as ${form ?? 'a drawn node'}, ${measured.offset_m} m from ${JSON.stringify(want.pos_m)} m and ${measured.angle_deg}° off its ${want.turn_deg}° turn about up`, measured);
  }
  return result('sockets', 'PASS', null, measured);
}

const jointsOf = (skins) => [...new Set((skins ?? []).flatMap((s) => s.joints ?? []))];
const result = (name, verdict, reason = null, measured = null) => ({ name, verdict, reason, ...(measured ? { measured } : {}) });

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
  if (!mine.bodies.length && !mine.shapes.length) return result('physics', 'INVALID', 'physics: the file holds no body or shape');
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
    const clip = clipNamed(theirs.clips, name);
    if (!clip) return { name, times: [], compared: [], verdict: 'FAIL', reason: `clips: the importer has no clip ${name}` };
    const row = { name, times: clip.times ?? [], compared: [], verdict: 'PASS', reason: null };
    const applied = theirs.applied?.animations?.[clip.name] ?? {};
    const differ = PER_ANIMATION.filter((k) => k in settings).find((k) => applied[k] !== settings[k]);
    if (differ) return { ...row, verdict: 'INCONCLUSIVE', reason: `settings_differ: ${differ}` };
    const grid = [];
    let offGrid = false;
    row.times.forEach((t, i) => {
      if (fps === undefined) return grid.push({ t, i });
      const k = Math.round(t * fps);
      if (Math.abs(t - k / fps) <= ON_GRID) grid.push({ t: k / fps, i });
      else if (!(i === row.times.length - 1 && Math.abs(t - length) <= ON_GRID)) offGrid = true;
    });
    if (offGrid) return { ...row, verdict: 'INCONCLUSIVE', reason: `off_grid: ${name}` };
    const picked = spread(grid, COMPARED);
    return { ...row, picked, compared: picked.map(({ t }) => t) };
  });
  const asked = rows.filter((r) => r.picked?.length);
  const at = asked.length ? ours([{ call: 'imported', file: gltf, times: Object.fromEntries(asked.map((r) => [r.name, r.compared])) }]) : { ok: true, clips: {} };
  return rows.map(({ picked, ...row }) => {
    if (!picked?.length) return row;
    if (!at?.ok) return { ...row, verdict: 'BLOCKED', reason: `ours_refused: ${at?.code ?? 'no reply'}` };
    const clip = clipNamed(theirs.clips, row.name);
    for (const [joint, worlds] of Object.entries(at.clips[row.name]?.worlds ?? {})) {
      for (const [j, { i }] of picked.entries()) {
        const d = off(worlds[j], clip.worlds?.[joint]?.[i]);
        if (!(d <= NEAR)) return { ...row, verdict: 'FAIL', reason: `clips: ${row.name} joint ${joint} at ${row.compared[j]} s is off by ${d}` };
      }
    }
    return row;
  });
}

function judge(fixture, from, given, settings, theirs, profile) {
  const { gltf } = from;
  const doc = JSON.parse(from.truth);
  const read = ours([{ call: 'imported', file: gltf }]);
  if (!read?.ok) return { blocked: `ours_refused: ${read?.code ?? 'no reply'}` };
  const mine = { ...read, meshes: (doc.nodes ?? []).filter((n) => n.mesh !== undefined).length, ...physicsOf(doc) };
  const sourced = {
    document: from.document, world: fixture.export?.gltf?.collision?.from, clips: fixture.export?.gltf?.clips, receipt: from.receipt, file: given.nodes,
    names: (given.nodes ?? []).map((n) => n.name), given, expect: fixture.expect, profile, profileName: fixture.profile,
  };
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
    lods: () => fileLevels(sourced, theirs),
    materials: () => materials(sourced, theirs),
    log: () => log(theirs),
    loop: () => loop(sourced, theirs),
    units: () => units(sourced, theirs),
    front: () => front(sourced, theirs),
    pivot: () => pivot(sourced, theirs),
    sockets: () => sockets(sourced, theirs),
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
function raise(ask, fixture) {
  const held = raised.find((a) => a.id === ask.id) ?? raised[raised.push({ ...ask, fixtures: [] }) - 1];
  if (!held.fixtures.includes(fixture)) held.fixtures.push(fixture);
}

let profiles = null;
function profileRows() {
  if (profiles) return profiles;
  profiles = new Map();
  let cursor = null;
  do {
    const reply = ours([{ call: 'deep_kinds', op: 'list', registry: ENGINE, ...(cursor ? { cursor } : {}) }]);
    for (const e of (reply?.registries ?? []).find((g) => g.name === ENGINE)?.entries ?? []) profiles.set(e.name, e.value);
    cursor = reply?.next || null;
  } while (cursor);
  return profiles;
}

async function laneImporter(work) {
  if (!importerPath || !isExecutable(importerPath)) {
    return { blocked: 'importer_missing', ask: { id: ASK, tool: 'import', what: `Link ${lane.importer ?? 'lanes.import.importer'} to the importer's executable in your own install; the lane never bundles or downloads one.` } };
  }
  const importer = session(importerPath, work);
  const described = await importer.ask({ op: 'describe' });
  if (!described?.importer) {
    await importer.end();
    return { blocked: `importer_failed: ${described?.error ?? 'no reply to describe'}` };
  }
  const known = load('import-options.json', {});
  const before = known[described.importer.name];
  const newOption = before ? (described.options ?? []).find((o) => !before.includes(o)) : null;
  known[described.importer.name] = described.options ?? [];
  save('import-options.json', known);
  return {
    importer: described.importer, runner: described.runner, newOption, end: importer.end,
    read: async ({ given, folder, fixture, variant, settings }) => {
      writeFileSync(join(folder, 'scene.gltf'), given);
      await importer.ask({ op: 'reset' });
      return importer.ask({ op: 'import', fixture: fixture.name, variant, gltf: join(folder, 'scene.gltf'), settings });
    },
  };
}

async function privateRunner() {
  const folder = resolve(process.env[runnerEnv] ?? runnerPath);
  if (!existsSync(join(folder, 'serve.mjs'))) {
    return { blocked: 'private_runner_missing', ask: { id: RUNNER_ASK, tool: 'import', what: `Install the private runner at ${home(folder)} (its serve.mjs), or point ${runnerEnv} at one; the lane never bundles or downloads it.` } };
  }
  const child = spawn(process.execPath, [join(folder, 'serve.mjs')], { cwd: folder, stdio: ['ignore', 'pipe', 'ignore'] });
  const end = async () => {
    if (child.exitCode === null && child.signalCode === null) return exited(child, () => child.kill());
    closePipes(child);
  };
  const url = await new Promise((found) => {
    const timer = setTimeout(() => found(null), STARTS_WITHIN);
    const settle = (value) => { clearTimeout(timer); found(value); };
    createInterface({ input: child.stdout }).on('line', (line) => { const at = /listening (http\S+)/.exec(line); if (at) settle(at[1]); });
    child.on('close', () => settle(null));
    child.on('error', () => settle(null));
  });
  const report = url ? await fetch(`${url}/report`).then((res) => res.json()).catch(() => null) : null;
  if (!report) {
    await end();
    return { blocked: `private_runner_failed: ${home(folder)} started no runner that lists its tools` };
  }
  return { folder, url, held: report.capabilities ?? [], end };
}

function privateImporter(runner, tool) {
  if (!runner.held.includes(tool)) {
    return { blocked: `tool_missing: ${tool}`, ask: { id: `${TOOL_ASK}:${tool}`, tool: 'import', what: `Install ${tool} in the private runner at ${home(runner.folder)}; the lane never bundles or downloads it.` } };
  }
  return {
    importer: { tool }, runner: null, newOption: null,
    read: async ({ bytes, settings }) => {
      try {
        const res = await fetch(`${runner.url}/${tool.split('@')[0]}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ params: { import: settings }, inputs: { file: bytes.toString('base64') } }) });
        const body = await res.json().catch(() => ({}));
        if (!body.outputs?.report) return { error: body.error ?? `${tool} answered ${res.status}` };
        return JSON.parse(Buffer.from(body.outputs.report, 'base64').toString('utf8'));
      } catch (e) { return { error: `${tool} can't be reached: ${e.message}` }; }
    },
  };
}

const importers = new Map();
let privateRun = null;
function importerFor(tool, work) {
  if (!importers.has(tool)) {
    importers.set(tool, tool === LANE_PROFILE ? laneImporter(work) : (privateRun ??= privateRunner()).then((runner) => (runner.blocked ? runner : privateImporter(runner, tool))));
  }
  return importers.get(tool);
}

async function run() {
  mkdirSync(storeFile('import-work'), { recursive: true });
  const work = mkdtempSync(join(storeFile('import-work'), 'run-'));
  try {
    for (const [index, r] of requests.entries()) answers.push(await fixtureRun(work, index, r));
  } finally {
    for (const importer of importers.values()) await (await importer).end?.();
    if (privateRun) await (await privateRun).end?.();
    rmSync(work, { recursive: true, force: true });
  }
}

async function fixtureRun(work, index, r) {
  const fixture = fixtures.get(r.fixture);
  const named = fixture?.profile ?? fixture?.export?.profile ?? LANE_PROFILE;
  const ready = existsSync(built('deep-show'));
  const row = (fixture?.profile || named !== LANE_PROFILE) && ready ? profileRows().get(named) : null;
  const tool = named === LANE_PROFILE ? LANE_PROFILE : row?.check?.tool;
  if (!tool) return answer(r, fixture, 'BLOCKED', ready ? `unknown_profile: ${named}` : 'ours_missing');
  const importer = await importerFor(tool, work);
  if (importer.blocked) {
    if (importer.ask) raise(importer.ask, r.fixture);
    return answer(r, fixture, 'BLOCKED', importer.blocked);
  }
  if (named !== LANE_PROFILE && (row.check.free !== true || row.check.decision === true)) return answer(r, fixture, 'BLOCKED', `decision_needed: ${named}`);
  if (!ready) return answer(r, fixture, 'BLOCKED', 'ours_missing');
  const from = fixture?.document ? documentSource(fixture, r.twin, work, index) : gltfSource(fixture);
  if (from.blocked) return answer(r, fixture, 'BLOCKED', from.blocked);
  const settings = tool === LANE_PROFILE ? from.sidecar ?? row?.import : row.import;
  if (!settings) return answer(r, fixture, 'BLOCKED', 'no_gltf: the sidecar is missing');
  const { source } = from;
  const given = r.twin ? JSON.stringify(Object.entries(r.twin.set ?? {}).reduce((d, [pointer, value]) => setAt(d, pointer, value), JSON.parse(source))) : source;
  const variant = r.twin?.name ?? 'own';
  const key = sha256({ importer: importer.importer, runner: importer.runner, settings, gltf: sha256(given) });
  const cached = storeFile(join('import-cache', `${key}.json`));
  let theirs = null;
  let cache = 'miss';
  if (existsSync(cached)) {
    theirs = JSON.parse(readFileSync(cached, 'utf8'));
    cache = 'hit';
  } else {
    const folder = join(work, String(index));
    mkdirSync(folder, { recursive: true });
    theirs = await importer.read({ given, bytes: r.twin ? Buffer.from(given) : from.bytes, folder, fixture, variant, settings });
    if (!theirs || theirs.error) return answer(r, fixture, 'BLOCKED', `importer_failed: ${theirs?.error ?? 'the importer stopped'}`, { importer: importer.importer, runner: importer.runner, key, cache, settings });
    if (typeof theirs.log === 'string') theirs.log = home(theirs.log);
    save(join('import-cache', `${key}.json`), theirs);
  }
  const evidence = storeFile(join('import-evidence', commit ?? 'none', `${slug(fixture.name)}--${slug(variant)}.json`));
  save(join('import-evidence', commit ?? 'none', `${slug(fixture.name)}--${slug(variant)}.json`), theirs);
  const oracle = { importer: importer.importer, runner: importer.runner, key, cache, settings, applied: theirs.applied ?? null, reply_sha256: sha256(theirs), evidence };
  const globalDiffer = Object.keys(settings).filter((k) => !PER_ANIMATION.includes(k)).find((k) => theirs.applied?.[k] !== settings[k]);
  const held = globalDiffer ? `settings_differ: ${globalDiffer}` : importer.newOption ? `new_option: ${importer.newOption}` : null;
  if (held) return answer(r, fixture, 'INCONCLUSIVE', held, oracle);
  const judged = judge(fixture, from, JSON.parse(given), settings, theirs, row);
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
