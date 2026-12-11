import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openEvidenceStore } from '../packages/evidence/dist/index.js';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../scripts/benchmark.mjs';

const TOOL = fileURLToPath(new URL('../packages/jobs/meshgen/tool/mesh.mjs', import.meta.url));
const RUNS = 5;
const LIMITS = { overhead_ms: 1000, store_ms: 2000 };
const RESULT_BYTES = 50_000_000;

function bigGlb() {
  const count = Math.floor(RESULT_BYTES / 12);
  const bin = Buffer.alloc(count * 12);
  for (let i = 0; i < count; i++) bin.writeFloatLE((i % 1000) / 1000, i * 12);
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 0 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count, type: 'VEC3', min: [0, 0, 0], max: [0.999, 0, 0] }],
    bufferViews: [{ buffer: 0, byteLength: bin.length }], buffers: [{ byteLength: bin.length }],
  };
  const text = Buffer.from(JSON.stringify(json).padEnd(Math.ceil(JSON.stringify(json).length / 4) * 4, ' '));
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const chunk = (type, body) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return [h, body]; };
  return Buffer.concat([head, ...chunk(0x4e4f534a, text), ...chunk(0x004e4942, bin)]);
}

function provider(glb) {
  const times = {};
  const server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      if (req.method === 'POST') {
        times.submitted = performance.now();
        return res.end(JSON.stringify({ task: 'bench' }));
      }
      if (req.url.startsWith('/v1/tasks/')) {
        times.finished = performance.now();
        return res.end(JSON.stringify({ task: 'bench', status: 'succeeded', progress: 100, result: { files: { glb: `http://127.0.0.1:${server.address().port}/files/bench.glb?sig=bench` } } }));
      }
      res.end(glb, () => { times.served = performance.now(); });
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, times, at: `127.0.0.1:${server.address().port}` })));
}

function runTool(at, journal) {
  const input = { params: { prompt: 'a knight in plate armour', use: 'ship', params: {}, candidates: 1 }, inputs: { image: [] }, call: { provider: at, key: 'b'.repeat(64), journal } };
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [TOOL], { stdio: ['pipe', 'pipe', 'ignore'] });
    const out = [];
    child.stdout.on('data', (c) => out.push(c));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve({ text: Buffer.concat(out).toString('utf8'), ended: performance.now() }) : reject(Error(`the hosted tool exited ${code}`))));
    child.stdin.end(JSON.stringify(input));
  });
}

async function once(glb, store, folder, n) {
  const p = await provider(glb);
  try {
    const started = performance.now();
    const { text, ended } = await runTool(p.at, join(folder, `journal-${n}.jsonl`));
    const answer = JSON.parse(text);
    const bytes = Buffer.from(answer.outputs.mesh, 'base64');
    await store.connect({ role: 'deepbuild', via: 'job' }).put({ bytes, kind: 'mesh', source: 'job:mesh/gen-hosted@1.0.0#mesh', redaction: 'complete', license: { name: 'LicenseRef-hosted-paid-plan', allows: ['export', 'report', 'post'] } });
    const stored = performance.now();
    return { overhead: ended - started - (p.times.finished - p.times.submitted), store: stored - p.times.served };
  } finally {
    p.server.close();
  }
}

if (process.argv[2] === 'judge') {
  const { current } = JSON.parse(readFileSync(0, 'utf8'));
  const targets = Object.fromEntries(Object.entries(LIMITS).map(([key, limit]) => {
    const read = current?.targets?.[key];
    return [key, judgeLimit({ limit, runs: read?.runs, loads: read?.loads, idle: read?.idle, fingerprint: current?.fingerprint })];
  }));
  const statuses = Object.values(targets).map((t) => t.status);
  const status = statuses.includes('FAIL') ? 'FAIL' : statuses.includes('BLOCKED') ? 'BLOCKED' : statuses.every((s) => s === 'PASS') ? 'PASS' : 'INCONCLUSIVE';
  const reason = Object.entries(targets).filter(([, t]) => t.status !== 'PASS').map(([key, t]) => `${key} ${t.status}: ${t.reason}`).join('; ');
  console.log(JSON.stringify({ task: 'generation-job', status, targets, ...(reason ? { reason } : {}) }));
} else {
  const folder = mkdtempSync(join(tmpdir(), 'deep-generation-bench-'));
  try {
    const glb = bigGlb();
    const store = await openEvidenceStore({ root: join(folder, 'evidence'), now: () => Date.now() });
    await once(glb, store, folder, 0);
    const readings = [];
    for (let k = 1; k <= RUNS; k++) {
      const mark = idleMark();
      const load = loadavg()[0];
      const reading = await once(glb, store, folder, k);
      readings.push({ ...reading, idle: idleSince(mark), load: { start: load, end: loadavg()[0] } });
    }
    const target = (key) => ({ runs: readings.map((r) => Math.round(r[key])), idle: readings.map((r) => r.idle), loads: readings.map((r) => r.load) });
    console.log(JSON.stringify({ task: 'generation-job', fingerprint: fingerprint(), bytes: glb.length, targets: { overhead_ms: target('overhead'), store_ms: target('store') } }));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
