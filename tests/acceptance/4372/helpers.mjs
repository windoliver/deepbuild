import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';
import { judgeLimit } from '../../../scripts/benchmark.mjs';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const HERE = fileURLToPath(new URL('.', import.meta.url));
export const ID = {
  1: '#4372.0a8577db',
  2: '#4372.b49eb497',
  3: '#4372.7fb08c63',
  4: '#4372.e9e5daa7',
  5: '#4372.b8be4e29',
};
export const CANVAS_SUITES = ['96', '160', '372', '386', '389', '1921', '2660'];
export const BUILD_ENV = { CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
export const WAIT_MINUTES = '60';
export const FRAMES = 120;
export const WARM_FRAMES = 60;
const THROTTLE = join(REPO, 'scripts', 'throttle.mjs');

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const tail = (text = '') => String(text ?? '').trim().split('\n').slice(-15).join('\n').slice(-3000);

export function granted(cls, argv, { env = {}, timeout = 6 * 3_600_000, input } = {}) {
  const run = spawnSync(process.execPath, [THROTTLE, cls, '--wait', WAIT_MINUTES, '--', ...argv], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout, killSignal: 'SIGKILL', input,
    env: { ...process.env, ...BUILD_ENV, ...env },
  });
  if (/^INCONCLUSIVE no grant/m.test(run.stdout ?? '')) assert.fail(`INCONCLUSIVE: no ${cls} grant within ${WAIT_MINUTES} minutes, so \`${argv.join(' ')}\` was not run: ${tail(run.stdout)}`);
  if (run.error) assert.fail(`BLOCKED: \`${argv.join(' ')}\` under a ${cls} grant did not finish: ${run.error.message}`);
  return run;
}

export function built(args) {
  const run = granted('build', ['cargo', 'build', '--locked', ...args]);
  if (run.status !== 0) assert.fail(`BLOCKED: cargo build --locked ${args.join(' ')} exited ${run.status}: ${tail(run.stderr)}`);
}

export const targetDir = () => process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
export const binary = (name, profile = 'debug') => join(targetDir(), profile, name);

export function lines(bin, args, inputs) {
  const text = inputs.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join('\n');
  const started = performance.now();
  const run = spawnSync(bin, args, { cwd: REPO, input: `${text}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_200_000, killSignal: 'SIGKILL' });
  const ms = performance.now() - started;
  if (run.error) throw Error(`${bin} ${args.join(' ')}: ${run.error.message}`);
  if (run.status !== 0) throw Error(`${bin} ${args.join(' ')} exited ${run.status ?? run.signal}: ${tail(run.stderr)}`);
  const out = run.stdout.split('\n').filter((line) => line !== '');
  if (out.length !== inputs.length) throw Error(`${bin} ${args.join(' ')}: ${out.length} answers to ${inputs.length} lines`);
  return { answers: out.map((line) => JSON.parse(line)), raw: out, ms };
}

export function verdictOf(name, readings, limit) {
  const verdict = judgeLimit({ limit, runs: readings.runs, fingerprint: readings.fingerprint, idle: readings.idle });
  const shown = `${name}: ${readings.runs.map((r) => (Number.isFinite(r) ? r.toFixed(3) : String(r))).join(', ')} against ${limit}; idle cores ${JSON.stringify(readings.idle)}; machine ${readings.fingerprint?.model} ${readings.fingerprint?.chip}`;
  console.log(`${verdict.status} ${shown}${verdict.reason ? `: ${verdict.reason}` : ''}`);
  return { ...verdict, shown };
}

export function holdsLimit(name, readings, limit) {
  const v = verdictOf(name, readings, limit);
  if (v.status === 'PASS') return;
  assert.fail(`${v.status === 'FAIL' ? 'FAIL' : v.status === 'BLOCKED' ? 'BLOCKED' : 'INCONCLUSIVE'}: ${v.shown}${v.reason ? `: ${v.reason}` : ''}`);
}

export function measured(mode, extra = []) {
  const run = granted('timed', [process.execPath, join(HERE, 'measure.mjs'), mode, ...extra]);
  const last = (run.stdout ?? '').trim().split('\n').reverse().find((line) => line.startsWith('{'));
  if (run.status !== 0 || !last) assert.fail(`BLOCKED: measure.mjs ${mode} exited ${run.status}: ${tail(run.stderr)}\n${tail(run.stdout)}`);
  return JSON.parse(last);
}

export function storeBytes(evidence, bytes) {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}

export function flatPng(width, height, rgba) {
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])) >>> 0, 0);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const row = Buffer.alloc(1 + 4 * width);
  for (let x = 0; x < width; x++) row.set(rgba, 1 + 4 * x);
  const raw = Buffer.alloc(row.length * height);
  for (let y = 0; y < height; y++) row.copy(raw, y * row.length);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export function gridGltf(columns, rows, ripple) {
  const vertices = (columns + 1) * (rows + 1);
  const pos = Buffer.alloc(vertices * 12);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      const v = j * (columns + 1) + i;
      const p = [i / columns - 0.5, 0.02 * Math.sin((v + ripple) * 0.37), j / rows - 0.5].map(Math.fround);
      p.forEach((value, k) => { pos.writeFloatLE(value, v * 12 + k * 4); lo[k] = Math.min(lo[k], value); hi[k] = Math.max(hi[k], value); });
    }
  }
  const idx = Buffer.alloc(columns * rows * 6 * 4);
  let at = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const a = j * (columns + 1) + i;
      for (const v of [a, a + columns + 1, a + 1, a + 1, a + columns + 1, a + columns + 2]) { idx.writeUInt32LE(v, at); at += 4; }
    }
  }
  const doc = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: vertices, type: 'VEC3', min: lo, max: hi },
      { bufferView: 1, componentType: 5125, count: columns * rows * 6, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.length }, { buffer: 0, byteOffset: pos.length, byteLength: idx.length }],
    buffers: [{ byteLength: pos.length + idx.length, uri: `data:application/octet-stream;base64,${Buffer.concat([pos, idx]).toString('base64')}` }],
  };
  return Buffer.from(JSON.stringify(doc));
}

export const HEAVY = {
  doc: '01JB4372000000000000000001',
  solo: '01JB4372000000000000000002',
  alpha: { layer: 'alpha-main', writer: 'agent:thread-alpha', thread: 'thread-alpha', session: 's-alpha' },
  bravo: { layer: 'bravo-main', writer: 'agent:thread-bravo', thread: 'thread-bravo', session: 's-bravo' },
  boxesPerLayer: 4_996,
  meshes: 8,
  images: 4,
  lights: 4,
};
export const boxId = (who, i) => `${who}.box${String(i).padStart(5, '0')}`;
export const ulid = (n) => `01JB4372P${String(n).padStart(17, '0')}`;

export function heavyScene(evidence) {
  const items = {};
  const put = (id, layer, order, item) => { items[id] = { id, name: id, layer, order, ...item }; };
  const { alpha, bravo } = HEAVY;
  put('cam', alpha.layer, 'a0', { kind: 'camera@1', params: { projection: 'perspective', position: [0, 80, 160], target: [0, 0, 0], fov: 50 } });
  for (let k = 0; k < HEAVY.lights; k++) put(`sun${k}`, alpha.layer, `a1${k}`, { kind: 'light.sun@1', params: { illuminance: 1, color: [1, 1, 1], shadow: false }, at: { rot: [-50 - 5 * k, 30 * k, 0] } });
  for (let k = 0; k < HEAVY.images; k++) {
    const map = storeBytes(evidence, flatPng(2048, 2048, [40 + 50 * k, 200 - 40 * k, 90, 255]));
    put(`mat${k}`, alpha.layer, `a2${k}`, { kind: 'material@1', params: { base_color: [1, 1, 1, 1], roughness: 0.7, maps: { base_color: map } } });
  }
  for (let k = 0; k < HEAVY.meshes; k++) {
    const who = k < HEAVY.meshes / 2 ? alpha : bravo;
    const mesh = storeBytes(evidence, gridGltf(250, 200, k));
    put(`${who === alpha ? 'alpha' : 'bravo'}.mesh${k}`, who.layer, `a3${k}`, { kind: 'mesh.asset@1', params: { sha256: mesh, node: 0 }, material: `mat${k % HEAVY.images}`, at: { pos: [-70 + 20 * k, 0, -60] } });
  }
  for (const [name, who, z] of [['alpha', alpha, -20], ['bravo', bravo, 20]]) {
    for (let i = 0; i < HEAVY.boxesPerLayer; i++) {
      put(boxId(name, i), who.layer, `b${String(i).padStart(5, '0')}`, { kind: 'mark.box@1', params: { size: [0.5, 0.5, 0.5] }, material: `mat${i % HEAVY.images}`, at: { pos: [(i % 100) - 50, Math.floor(i / 100) * 0.6, z] } });
    }
  }
  return {
    format: 1, id: HEAVY.doc, profile: 'scene', title: 'heavy.scene', description: 'The design\'s heavy 3D fixture: two writer layers, 8 meshes of 100,000 triangles, 9,992 boxes, 4 images of 2,048 px and 4 lights.',
    size: [1280, 720], camera: 'cam', transport: { span: '60s' },
    requires: { modules: { scene3d: '^1' } },
    layers: { [alpha.layer]: { writer: alpha.writer, title: 'Alpha', order: 'a0' }, [bravo.layer]: { writer: bravo.writer, title: 'Bravo', order: 'a1' } },
    channels: { slide: { target: `items/${boxId('alpha', 0)}/at/pos/0`, type: 'f32', keys: { k0: { t: '0s', value: -50, interp: 'linear' }, k1: { t: '60s', value: 50, interp: 'linear' } } } },
    items,
  };
}

export function soloScene(document) {
  const solo = structuredClone(document);
  delete solo.layers;
  for (const item of Object.values(solo.items)) delete item.layer;
  return { ...solo, id: HEAVY.solo, title: 'heavy.scene, one writer' };
}

export function isDocument(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && typeof value.format === 'number'
    && value.items !== null && typeof value.items === 'object' && !Array.isArray(value.items);
}

function documentsIn(value, pointer, out, depth) {
  if (isDocument(value)) { out.push({ pointer, doc: value }); return; }
  if (depth >= 3 || value === null || typeof value !== 'object') return;
  for (const [key, inner] of Object.entries(value)) documentsIn(inner, `${pointer}/${key}`, out, depth + 1);
}

function jsonFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === 'node_modules' || name === 'vendor') return [];
    if (statSync(path).isDirectory()) return jsonFiles(path);
    return name.endsWith('.json') ? [path] : [];
  });
}

export function fixtureDocuments() {
  const folders = [...CANVAS_SUITES.map((n) => join(REPO, 'tests', 'acceptance', n)), join(HERE, 'fixtures', 'documents')];
  const out = [];
  for (const folder of folders) {
    for (const file of jsonFiles(folder).sort()) {
      let parsed;
      try { parsed = JSON.parse(readFileSync(file, 'utf8')); } catch { continue; }
      const found = [];
      documentsIn(parsed, '', found, 0);
      for (const { pointer, doc } of found) out.push({ key: `${relative(REPO, file)}#${pointer}`, doc });
    }
  }
  return out;
}

export const answerOf = (answer) => (typeof answer?.bytes === 'string'
  ? { sha256: answer.sha256, bytes_sha256: sha256(answer.bytes), bytes_length: Buffer.byteLength(answer.bytes) }
  : answer);

export const ROUNDTRIPS = {
  'unknown-kinds': {
    apply: { writer: 'agent:thread-alpha', patches: [{ patch: ulid(1), doc: 'doc-4372-unknown', base: 0, reason: 'a known item changes beside unknown ones', ops: [{ op: 'set', id: 'alpha.slab', path: 'items/alpha.slab/params/width', value: 7 }] }] },
    a: [['alpha.n2', ['at', 'pos'], [10, 10, 0]]],
    b: [['you.n1', ['name'], 'Node one, renamed']],
  },
};

export function roundtripDoc(name) {
  return JSON.parse(readFileSync(join(HERE, 'fixtures', 'documents', `${name}.json`), 'utf8'));
}

export function edited(doc, changes) {
  const out = structuredClone(doc);
  for (const [id, path, value] of changes) {
    let at = out.items[id];
    for (const step of path.slice(0, -1)) at = at[step];
    at[path.at(-1)] = value;
  }
  return out;
}

export function unknownItems(doc) {
  const known = /^(rect|camera|mark\.box|material|light\.sun|test\.slab)@/;
  return Object.keys(doc.items).filter((id) => !known.test(doc.items[id].kind));
}

export function roundtripAnswers(planted = []) {
  const bin = binary('deep-canvas');
  const out = {};
  for (const [name, plan] of Object.entries(ROUNDTRIPS)) {
    const doc = roundtripDoc(name);
    const applied = lines(bin, ['apply', ...planted], [{ doc, ...plan.apply }]);
    const merged = lines(bin, ['merge', ...planted], [{ base: doc, a: edited(doc, plan.a), b: edited(doc, plan.b) }]);
    out[name] = { doc, apply: applied.answers[0], merge: merged.answers[0] };
  }
  return out;
}

export function roundtripDifferences(answers, recorded) {
  const problems = [];
  for (const [name, { doc, apply, merge }] of Object.entries(answers)) {
    for (const [op, answer, hashField] of [['apply', apply, 'hash'], ['merge', merge, 'hash']]) {
      const expect = recorded[name]?.[op];
      if (!expect) { problems.push(`${name}: no recorded ${op} answer from the merge base`); continue; }
      if (answer?.outcome !== expect.outcome) problems.push(`${name}: ${op} answered ${answer?.outcome}, the merge base ${expect.outcome}: ${JSON.stringify(answer?.issues ?? answer).slice(0, 400)}`);
      if (answer?.[hashField] !== expect.hash) problems.push(`${name}: ${op}'s revision hash ${answer?.[hashField]} is not the merge base's ${expect.hash}`);
      const result = answer?.doc;
      for (const id of unknownItems(doc)) {
        const before = JSON.stringify(doc.items[id]);
        const after = JSON.stringify(result?.items?.[id]);
        if (before === after) continue;
        const lost = Object.keys(doc.items[id]).filter((k) => !(k in (result?.items?.[id] ?? {})));
        const lostParams = Object.keys(doc.items[id].params ?? {}).filter((k) => !(k in (result?.items?.[id]?.params ?? {})));
        problems.push(`${name}: ${op} changed the unknown item ${id} (${doc.items[id].kind})${lost.length ? `, dropping ${lost.join(', ')}` : ''}${lostParams.length ? `, dropping params ${lostParams.join(', ')}` : ''}: was ${before.slice(0, 300)}, now ${String(after).slice(0, 300)}`);
      }
    }
  }
  return problems;
}

export function canonicalDifferences(recorded, planted = []) {
  const docs = fixtureDocuments();
  const problems = [];
  const keys = Object.keys(recorded);
  const byKey = new Map(docs.map((d) => [d.key, d.doc]));
  const missing = keys.filter((k) => !byKey.has(k));
  if (missing.length) problems.push(`BLOCKED: fixture documents the merge base read are gone: ${missing.join(', ')}`);
  const unrecorded = docs.filter((d) => !(d.key in recorded)).map((d) => d.key);
  if (unrecorded.length) problems.push(`BLOCKED: fixture documents the merge base never read: ${unrecorded.join(', ')}`);
  const present = keys.filter((k) => byKey.has(k));
  const changedInput = present.filter((k) => sha256(JSON.stringify(byKey.get(k))) !== recorded[k].input);
  if (changedInput.length) problems.push(`BLOCKED: fixture documents edited since the merge base: ${changedInput.join(', ')}`);
  const answers = lines(binary('deep-canvas'), ['canonical', ...planted], present.map((k) => ({ doc: byKey.get(k) }))).answers;
  for (const [i, key] of present.entries()) {
    const now = answerOf(answers[i]);
    if (JSON.stringify(now) !== JSON.stringify(recorded[key].answer)) problems.push(`${key}: canonical answer ${JSON.stringify(now).slice(0, 300)} is not the merge base's ${JSON.stringify(recorded[key].answer).slice(0, 300)}`);
  }
  return { problems, count: present.length };
}

export const recordedBase = () => JSON.parse(readFileSync(join(HERE, 'fixtures', 'base-canonical.json'), 'utf8'));
