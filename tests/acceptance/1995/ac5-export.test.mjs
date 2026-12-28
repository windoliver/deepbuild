import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { TRIANGLE, TRIANGLE_NORMALS } from './fixtures.mjs';
import { DOC, EVIDENCE_LAYOUT, Gltf, PEER, TEST_MS, blocked, brief, folder, glbJson, judgeFails, judgePasses, none, rgbaPng, showRun, tidy } from './helpers.mjs';

after(tidy);

const ELEMENTS = 1000;
const CLIP = 'spin';
const SWARM = 'swarm';
const STATES = ['written', 'listed'];
const LICENSE = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };
const CAMERA = { kind: 'camera@1', params: { projection: 'perspective', position: [6, 5, 8], target: [0, 0.5, 0], fov: 40 } };
const ONE_HASH = /^([0-9a-f])\1{63}$/;

function meshAsset() {
  const file = new Gltf();
  return file.glb({ meshes: [{ primitives: [{ attributes: { POSITION: file.bounded(TRIANGLE), NORMAL: file.floats(TRIANGLE_NORMALS) }, mode: 4 }] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }] });
}

function remapped(value, ids, hash) {
  if (typeof value === 'string') {
    const [head, ...anchor] = value.split('#');
    if (ids.has(head)) return [ids.get(head), ...anchor].join('#');
    return ONE_HASH.test(value) ? hash : value;
  }
  if (Array.isArray(value)) return value.map((v) => remapped(v, ids, hash));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, remapped(v, ids, hash)]));
  return value;
}

function instancer() {
  const ids = Array.from({ length: ELEMENTS }, (_, i) => i);
  return {
    seed: { kind: 'mark.box@1', params: { size: [0.1, 0.1, 0.1] }, visible: false },
    [SWARM]: {
      kind: 'instance@1',
      params: {
        of: ['seed'], ids, pos: ids.map((i) => [(i % 40) * 0.3, 0.05, Math.floor(i / 40) * 0.3]),
        attrs: { tint: ids.map((i) => [((i * 37) % 256) / 255, ((i * 91) % 256) / 255, ((i * 13) % 256) / 255]) },
      },
    },
  };
}

const LOGIC = 'brain';
const UNITS = 4;
const MESH_CAPS = { chunks: 1, max_vertices: 64, max_indices: 192 };
const WRITES = {
  live: { type: 'bool', count: UNITS }, gen: { type: 'i32', count: UNITS }, pos: { type: 'vec3', count: UNITS }, hp: { type: 'f64', count: UNITS },
  positions: { type: 'vec3', count: MESH_CAPS.max_vertices }, indices: { type: 'i32', count: MESH_CAPS.max_indices }, counts: { type: 'i32', count: 2 },
};

function wasmProgram() {
  const leb = (n) => {
    const out = [];
    do {
      let b = n & 0x7f;
      n >>>= 7;
      if (n) b |= 0x80;
      out.push(b);
    } while (n);
    return out;
  };
  const name = (text) => [...leb(text.length), ...Buffer.from(text, 'utf8')];
  const section = (id, body) => [id, ...leb(body.length), ...body];
  const exports = [['memory', 2, 0], ['reads_at', 3, 0], ['writes_at', 3, 1], ['init', 0, 0], ['step', 0, 1]];
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, [1, 0x60, 1, 0x7e, 0]),
    ...section(3, [2, 0, 0]),
    ...section(5, [1, 1, 1, 1]),
    ...section(6, [2, 0x7f, 0, 0x41, 0, 0x0b, 0x7f, 0, 0x41, 0x80, 0x20, 0x0b]),
    ...section(7, [exports.length, ...exports.flatMap(([n, kind, index]) => [...name(n), kind, index])]),
    ...section(10, [2, 2, 0, 0x0b, 2, 0, 0x0b]),
  ]);
}

const fed = (array, as) => ({ array: `${LOGIC}.${array}`, as });

function logicFed(program) {
  return {
    [LOGIC]: { kind: 'logic@1', params: { program, step_rate: 60, reads: [], writes: WRITES } },
    units: { kind: 'instance@1', params: { of: ['seed'], live: fed('live', 'bool'), gen: fed('gen', 'u32'), pos: fed('pos', 'f32') } },
    post: { kind: 'mark.box@1', params: { size: [0.3, 0.3, 0.3] }, at: { pos: [3, 0.15, 0] } },
  };
}

const UNFIXTURED = {
  'instance@1': () => ({ [SWARM]: null }),
  'mark.bar@1': (k) => ({ [`k${k}`]: { kind: 'mark.bar@1', params: { anchor: 'units', fill: fed('hp', 'f64'), offset: 12, hide_at: 0.99, role: 'accent' } } }),
  'mesh.logic@1': (k) => ({ [`k${k}`]: { kind: 'mesh.logic@1', params: { logic: LOGIC, ...MESH_CAPS, positions: 'positions', indices: 'indices', counts: 'counts' } } }),
  'mesh.ribbon@1': (k) => ({ [`k${k}`]: { kind: 'mesh.ribbon@1', params: { from: 'mover', to: 'post', value: 1, scale: 0.05 } } }),
};

function composed(kinds, hashes) {
  const items = { cam: CAMERA, mover: { kind: 'mark.box@1', params: { size: [0.5, 0.5, 0.5] }, at: { pos: [0, 0.25, 0] } }, ...instancer(), ...logicFed(hashes.program) };
  const unplaced = [];
  kinds.forEach((row, k) => {
    const fixture = row?.fixture;
    const held = fixture?.document?.items ?? {};
    if (!fixture?.item || !held[fixture.item]) {
      const own = UNFIXTURED[row?.kind];
      if (!own) {
        unplaced.push(row?.kind);
        return;
      }
      for (const [id, item] of Object.entries(own(k))) if (item) items[id] = item;
      return;
    }
    const ids = new Map(Object.keys(held).filter((id) => id !== 'cam').map((id) => [id, id === fixture.item ? `k${k}` : `k${k}${id.replace(/[^a-z0-9]/gi, '').toLowerCase()}`]));
    const hash = row.kind.startsWith('mark.image') ? hashes.image : hashes.mesh;
    for (const [id, item] of Object.entries(held)) {
      if (id === 'cam') continue;
      const { id: _id, name: _name, order: _order, ...rest } = item;
      items[ids.get(id)] = remapped(rest, ids, hash);
    }
  });
  const withIds = {};
  Object.entries(items).forEach(([id, item], order) => { withIds[id] = { id, name: id, order: `a${String(order).padStart(4, '0')}`, ...item }; });
  const document = {
    id: 'doc-1995', format: 1, profile: 'scene', title: 'Every kind', description: 'One item of every registered scene kind, a clip and an instancer of 1,000 tinted elements: a #1995 acceptance fixture.',
    size: [960, 540], camera: 'cam', safe: 24, seed: 1995, requires: { modules: { scene3d: '^1', building: '^1', logic: '^1' } },
    assets: {
      mesh: { sha256: hashes.mesh, kind: 'mesh', license: LICENSE }, picture: { sha256: hashes.image, kind: 'image', license: LICENSE },
      [`${LOGIC}_program`]: { sha256: hashes.program, license: LICENSE },
    },
    transport: { span: '2s', frame_rate: [60, 1] },
    channels: { [CLIP]: { target: 'items/mover/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '2s', value: 4, interp: 'linear' } } } },
    items: withIds,
  };
  return { document, unplaced };
}

function expectedRows(document) {
  const items = Object.entries(document.items).map(([id, item]) => ({ kind: 'item', path: id, label: `item ${id} (${item.kind})` }));
  const attributes = Object.entries(document.items).flatMap(([id, item]) => Object.keys(item.params?.attrs ?? {}).map((name) => ({ kind: 'attribute', path: `${id}/${name}`, label: `attribute ${id}/${name}` })));
  return [...items, { kind: 'clip', path: CLIP, label: `clip ${CLIP}` }, ...attributes];
}

function rowsProblems(rows, wanted) {
  const found = [];
  rows.forEach((row, i) => {
    if (!row || typeof row.path !== 'string' || typeof row.kind !== 'string' || !STATES.includes(row.state) || typeof row.why !== 'string') found.push(`contents row ${i} isn't {path, kind, state: written | listed, why}: ${brief(row, 200)}`);
    else if (row.state === 'listed' && !row.why.trim()) found.push(`contents row ${i}, ${row.path}, is listed with no reason`);
  });
  for (const w of wanted) {
    const n = rows.filter((row) => row?.path === w.path && row?.kind === w.kind).length;
    if (n !== 1) found.push(`${w.label} has ${n} rows in the export receipt's contents, not one`);
  }
  const written = (path, kind) => rows.find((row) => row?.path === path && row?.kind === kind)?.state === 'written';
  if (!written(SWARM, 'item')) found.push(`item ${SWARM}, the instancer, isn't written`);
  if (!written(`${SWARM}/tint`, 'attribute')) found.push(`attribute ${SWARM}/tint, the elements' tint, isn't written`);
  return found;
}

function instanceProblems(json) {
  const found = [];
  const instanced = (json.nodes ?? []).map((node, n) => [n, node?.extensions?.EXT_mesh_gpu_instancing?.attributes]).filter(([, a]) => a && typeof a === 'object');
  if (!instanced.length) return ['the file has no node with EXT_mesh_gpu_instancing, so the instancer is not written as one'];
  if (!instanced.some(([, a]) => Object.keys(a).some((name) => /TINT/i.test(name)))) found.push('no instanced node in the file carries a tint attribute');
  for (const [n, attributes] of instanced) {
    for (const [name, a] of Object.entries(attributes)) {
      const count = json.accessors?.[a]?.count;
      if (count !== ELEMENTS) found.push(`the instance attribute ${name} of node ${n} has count ${count}, not ${ELEMENTS}`);
    }
  }
  return found;
}

test('AC5 #1995.9ac84644 a document with one item of every registered kind, one clip and an instancer of 1,000 tinted elements exports with a receipt row for each item, the clip and each declared attribute, and every instance attribute in the file has count 1,000', { timeout: TEST_MS }, () => {
  const sampleDoc = { items: { cam: CAMERA, ball: { kind: 'ball@1' }, [SWARM]: { kind: 'instance@1', params: { attrs: { tint: [] } } } } };
  const wanted = expectedRows(sampleDoc);
  const honest = wanted.map((w) => ({ path: w.path, kind: w.kind, state: 'written', why: '' }));
  judgePasses(rowsProblems(honest, wanted), 'a receipt with a row for each');
  judgeFails(rowsProblems(honest.filter((r) => r.path !== 'ball'), wanted), 'item ball (ball@1)', 'a planted exporter that leaves out one item kind without a row');
  const file = (count) => ({ nodes: [{ extensions: { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: 0, _TINT: 1 } } } }], accessors: [{ count: ELEMENTS }, { count }] });
  judgePasses(instanceProblems(file(ELEMENTS)), 'a file of 1,000 tints');
  judgeFails(instanceProblems(file(999)), '_TINT of node 0 has count 999, not 1000', 'a planted exporter that writes 999 tints');

  const evidence = folder();
  const hashes = { mesh: EVIDENCE_LAYOUT(evidence, meshAsset()), image: EVIDENCE_LAYOUT(evidence, rgbaPng(8, [200, 120, 40, 255])), program: EVIDENCE_LAYOUT(evidence, wasmProgram()) };
  const [listing] = showRun(evidence, [{ call: 'kinds' }]);
  const kinds = (Array.isArray(listing?.kinds) ? listing.kinds : []).filter((row) => row?.fixture?.document?.profile === 'scene');
  if (kinds.length < 10) blocked(`deep-show's kinds call lists ${kinds.length} scene kinds with a fixture, too few to hold every registered kind: ${brief(listing, 600)}`);
  const { document, unplaced } = composed(kinds, hashes);
  const placed = new Set(Object.values(document.items).map((item) => item.kind));
  const missing = kinds.map((row) => row.kind).filter((kind) => !placed.has(kind));
  if (missing.length) blocked(`the document holds no item of ${missing.join(', ')}: the kinds call gives them no fixture item (${unplaced.join(', ')}) and this suite builds none for them (README: Redraft)`);

  const out = join(evidence, 'every-kind.glb');
  const [shown, exported] = showRun(evidence, [
    { call: 'deep show', peer: PEER, doc: DOC, document, include: ['issues'] },
    { call: 'export', doc: DOC, out, video: { codec: 'gltf' }, range: { still: { t: 0 } }, gltf: { keep: { ids: 'extras' }, clips: { [CLIP]: { span: [0, 2], sample: [10, 1], loop: false } } } },
  ]);
  if (shown?.outcome !== 'presented') blocked(`the document of every kind isn't presented, so it can't be exported: ${brief(shown, 1500)}`);
  assert.equal(exported?.outcome, 'exported', `the document of every kind is exported: ${brief(exported, 2500)}`);
  const receipt = exported.receipt ?? {};
  assert.ok(Array.isArray(receipt.contents), `the export receipt has no contents list: ${brief(receipt, 800)}`);
  none(rowsProblems(receipt.contents, expectedRows(document)), `the export receipt has one row for each of the ${Object.keys(document.items).length} items, the clip and each declared attribute`);
  assert.ok(existsSync(out), `the export wrote no file at ${out}`);
  none(instanceProblems(glbJson(readFileSync(out))), `every instance attribute in the file has count ${ELEMENTS}`);
});
