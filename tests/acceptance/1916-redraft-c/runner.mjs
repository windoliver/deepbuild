import { createServer } from 'node:http';

const CONVERT = 'stl-in@1.0.0';
const IMPORT = 'glb-import@1.0.0';
const IMPORT_DROPS_ONE = 'glb-import-drops-one@1.0.0';

function stlTriangles(text) {
  const name = /^\s*solid[ \t]*([^\r\n]*)/.exec(text)?.[1].trim() || 'mesh';
  const corners = [...text.matchAll(/^\s*vertex\s+(\S+)\s+(\S+)\s+(\S+)/gm)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])]);
  if (!corners.length || corners.length % 3 !== 0 || corners.flat().some((v) => !Number.isFinite(v))) throw Error('the file is no ASCII STL with whole triangles');
  return { name, corners };
}

function pad(bytes, fill) {
  const extra = (4 - (bytes.length % 4)) % 4;
  return Buffer.concat([bytes, Buffer.alloc(extra, fill)]);
}

function glbOf(name, corners) {
  const positions = Buffer.alloc(corners.length * 12);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  corners.forEach(([x, y, z], i) => {
    const p = [x * 0.001, z * 0.001, -y * 0.001];
    p.forEach((v, k) => {
      positions.writeFloatLE(v, i * 12 + k * 4);
      min[k] = Math.min(min[k], Math.fround(v));
      max[k] = Math.max(max[k], Math.fround(v));
    });
  });
  const json = {
    asset: { version: '2.0', generator: CONVERT },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: corners.length, type: 'VEC3', min, max }],
    bufferViews: [{ buffer: 0, byteLength: positions.length }],
    buffers: [{ byteLength: positions.length }],
  };
  const jsonChunk = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const binChunk = pad(positions, 0);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binChunk.length, 8);
  const chunk = (type, body) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]); };
  return Buffer.concat([head, chunk(0x4e4f534a, jsonChunk), chunk(0x004e4942, binChunk)]);
}

function convert(params, inputs) {
  if (params.from !== 'stl' || params.to !== 'glb') return { refused: `${CONVERT} reads STL into .glb only` };
  const { name, corners } = stlTriangles(Buffer.from(inputs.file, 'base64').toString('utf8'));
  const receipt = { tool: CONVERT, contents: [{ path: name, kind: 'object', state: 'kept', why: `the solid ${name}, ${corners.length / 3} triangles, millimetres to metres, +Z up to +Y up` }] };
  return { outputs: { mesh: glbOf(name, corners).toString('base64'), receipt: Buffer.from(JSON.stringify(receipt)).toString('base64') } };
}

function readGlb(bytes) {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67) throw Error('the file is no binary glTF');
  const size = bytes.readUInt32LE(12);
  return JSON.parse(bytes.subarray(20, 20 + size).toString('utf8'));
}

function importGlb(tool, inputs, dropOne) {
  const json = readGlb(Buffer.from(inputs.file, 'base64'));
  const meshes = (json.meshes ?? []).map((m, i) => ({
    name: m.name ?? `mesh ${i}`,
    triangles: (m.primitives ?? []).reduce((sum, p) => sum + Math.floor((json.accessors?.[p.indices ?? p.attributes?.POSITION]?.count ?? 0) / 3), 0),
  }));
  if (dropOne && meshes.length) meshes[0].triangles -= 1;
  const report = { importer: tool, meshes, materials: (json.materials ?? []).length, skins: (json.skins ?? []).length, animations: (json.animations ?? []).length, errors: [], warnings: [] };
  const log = `${tool}: headless import of one .glb\n${meshes.map((m) => `mesh ${m.name}: ${m.triangles} triangles`).join('\n')}\ndone\n`;
  return { outputs: { report: Buffer.from(JSON.stringify(report)).toString('base64'), log: Buffer.from(log).toString('base64') } };
}

const routes = {
  [`/${CONVERT}`]: ({ params, inputs }) => convert(params, inputs),
  [`/${IMPORT}`]: ({ inputs }) => importGlb(IMPORT, inputs, false),
  [`/${IMPORT_DROPS_ONE}`]: ({ inputs }) => importGlb(IMPORT_DROPS_ONE, inputs, true),
};

const server = createServer((req, res) => {
  const answer = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (req.method === 'GET' && req.url === '/report') return answer(200, { weights: [], capabilities: [CONVERT, IMPORT, IMPORT_DROPS_ONE] });
  const route = routes[req.url ?? ''];
  if (req.method !== 'POST' || !route) return answer(404, { error: `no tool at ${req.method} ${req.url}` });
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    try { answer(200, route(JSON.parse(Buffer.concat(chunks).toString('utf8')))); } catch (e) { answer(500, { error: e instanceof Error ? e.message : String(e) }); }
  });
});
server.listen(0, '127.0.0.1', () => process.stdout.write(`listening http://127.0.0.1:${server.address().port}\n`));
