import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { FIELDS, REPO, VERTICES, filesUnder, ran, release, scratch, sha256, threadEnv, writtenLines } from './helpers.mjs';

const VOLATILE = /(?:^|_)(?:ms|ns|us|elapsed|timing|took|wall|thread|threads|allocs|heap|reading|footprint)$/;
const ITEMS = 10_000;
const PACK = join(REPO, 'packs', 'chrome-fx-1.0.0');

export function withoutVolatile(value) {
  if (Array.isArray(value)) return value.map(withoutVolatile);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !VOLATILE.test(key)).map(([key, inner]) => [key, withoutVolatile(inner)]));
}

const answersDigest = (stdout) => sha256(JSON.stringify(String(stdout).split('\n').filter(Boolean).map((line) => withoutVolatile(JSON.parse(line)))));
const slabId = (i) => `slab${String(i).padStart(5, '0')}`;

export function boardOf10k(widthOf = (i) => 1 + (i % 17) * 0.25) {
  const items = {};
  for (let i = 0; i < ITEMS; i++) items[slabId(i)] = { id: slabId(i), kind: 'test.slab@3', layer: 'you-main', name: `Slab ${i}`, order: `a${String(i).padStart(5, '0')}`, params: { width: widthOf(i) } };
  return { format: 1, id: 'doc-4393-board', profile: 'board', title: 'Ten thousand slabs', description: 'A board of 10,000 test.slab@3 items for the check and merge stages.', size: [1280, 720], layers: { 'you-main': { writer: 'you:you', title: 'You', order: 'a0' } }, items };
}

export function graphOf10k() {
  const nodes = [], edges = [];
  for (let c = 0; c < 1_000; c++) {
    for (let k = 0; k < 10; k++) nodes.push({ id: `c${c}n${k}`, w: 40 + ((c + k) % 5) * 8, h: 24 });
    for (let k = 1; k < 10; k++) edges.push({ id: `c${c}e${k}`, a: `c${c}n${Math.floor((k - 1) / 2)}`, b: `c${c}n${k}` });
  }
  return { nodes, edges };
}

export function sceneOf10k() {
  const items = {
    cam: { id: 'cam', name: 'cam', order: 'a0', kind: 'camera@1', params: { projection: 'perspective', position: [0, 80, 160], target: [0, 0, 0], fov: 50 } },
    sun: { id: 'sun', name: 'sun', order: 'a1', kind: 'light.sun@1', params: { illuminance: 1, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 30, 0] } },
  };
  for (let i = 0; i < ITEMS - 2; i++) {
    const id = `box${String(i).padStart(5, '0')}`;
    items[id] = { id, name: id, order: `b${String(i).padStart(5, '0')}`, kind: 'mark.box@1', params: { size: [0.25 + (i % 7) * 0.05, 0.5, 0.5] }, at: { pos: [(i % 100) - 50, Math.floor(i / 100) * 0.6, (i % 13) - 6] } };
  }
  return { format: 1, id: '01JB4393000000000000000001', profile: 'scene', title: 'Ten thousand boxes', description: 'A scene of 9,998 mark.box@1 items, a camera and a sun, for the scene3d build stage.', size: [1280, 720], camera: 'cam', transport: { span: '10s' }, requires: { modules: { scene3d: '^1' } }, items };
}

function edited(doc, from, to, width) {
  const copy = structuredClone(doc);
  for (let i = from; i < to; i++) copy.items[slabId(i)].params.width = width;
  return copy;
}

export const STAGES = {
  'deep-canvas check, 10,000 items': (env) => {
    const r = ran(release('deep-canvas'), ['check'], { input: `${JSON.stringify({ doc: boardOf10k() })}\n`, env });
    return { digest: answersDigest(r.stdout), ms: r.ms, real: r.real, cpu: r.cpu };
  },
  'deep-canvas merge, 10,000 items': (env) => {
    const base = boardOf10k();
    const r = ran(release('deep-canvas'), ['merge'], { input: `${JSON.stringify({ base, a: edited(base, 0, 200, 9.5), b: edited(base, 5_000, 5_200, 7.25) })}\n`, env });
    return { digest: answersDigest(r.stdout), ms: r.ms, real: r.real, cpu: r.cpu };
  },
  'deep-graph layered layout, 10,000 nodes in 1,000 components': (env) => {
    const r = ran(release('deep-graph'), ['layout'], { input: `${JSON.stringify({ graph: graphOf10k(), layout: { algo: 'layered', seed: 4393 } })}\n`, env });
    const answer = JSON.parse(String(r.stdout).trim());
    if (answer.ok !== true) throw Error(`deep-graph refused the 10,000-node graph: ${JSON.stringify(answer).slice(0, 1500)}`);
    return { digest: answersDigest(r.stdout), ms: r.ms, real: r.real, cpu: r.cpu };
  },
  'deep-replica --chrome-fx-check, the #1436 chrome-fx@1 pack on the CPU interpreter': (env) => {
    const out = scratch('chrome');
    try {
      const run = ran(release('deep-replica'), ['--chrome-fx-check', PACK, '--out', out], { env });
      const files = filesUnder(out).map(([path, bytes]) => [path, path.endsWith('.json') ? sha256(JSON.stringify(withoutVolatile(JSON.parse(bytes.toString('utf8'))))) : sha256(bytes)]);
      return { digest: sha256(JSON.stringify(files)), ms: run.ms, real: run.real, cpu: run.cpu };
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  },
  'deep-show scene3d build, 10,000 items': (env) => {
    const evidence = scratch('evidence');
    try {
      const document = sceneOf10k();
      const scenario = {
        evidence,
        sessions: { 's-4393': { thread: 'thread-4393', name: 'Probe', process: { pid: 4100, start: 1000 } } },
        processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }],
        panels: { main: { rect: [0, 0, 1280, 720] } },
        docs: { [document.id]: { panel: 'main' } },
        calls: [{ call: 'deep_show', session: 's-4393', doc: document.id, document }, { call: 'frames', doc: document.id, count: 1, step: '1f', pixels: false }],
      };
      const r = ran(release('deep-show'), ['run'], { input: `${JSON.stringify(scenario)}\n`, env });
      const answer = JSON.parse(String(r.stdout).trim().split('\n').at(-1));
      const refused = (answer.replies ?? []).filter((reply) => reply?.outcome === 'refused' || reply?.ok === false);
      if (answer.ok !== true || refused.length) throw Error(`deep-show run refused the 10,000-item scene: ${JSON.stringify(answer).slice(0, 1500)}`);
      return { digest: sha256(JSON.stringify(withoutVolatile(answer))), ms: r.ms, real: r.real, cpu: r.cpu };
    } finally {
      rmSync(evidence, { recursive: true, force: true });
    }
  },
};

export function exprBatchStage(probe) {
  return (env) => {
    const dir = scratch('fields');
    try {
      const fields = writtenLines(dir, 'fields.txt', FIELDS);
      const r = ran(probe, ['values', fields, String(VERTICES)], { env });
      return { digest: sha256(r.stdout), ms: r.ms, real: r.real, cpu: r.cpu };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

export function withBuilds(stages, failed) {
  return Object.fromEntries(Object.entries(stages).map(([name, stage]) => {
    const bin = name.split(' ')[0];
    return [name, failed[bin] ? () => { throw Error(`${bin} does not build here: ${failed[bin]}`); } : stage];
  }));
}

export function digestsByThreads(stages, threadCounts, extra = {}) {
  const out = {};
  for (const [name, stage] of Object.entries(stages)) {
    out[name] = {};
    for (const threads of threadCounts) {
      try {
        out[name][threads] = stage(threadEnv(threads, extra)).digest;
      } catch (error) {
        out[name][threads] = `BLOCKED: ${error.message.slice(0, 600)}`;
      }
    }
  }
  return out;
}

export function invarianceProblems(digests) {
  return Object.entries(digests).flatMap(([name, byThreads]) => {
    const blocked = Object.entries(byThreads).filter(([, d]) => d.startsWith('BLOCKED'));
    if (blocked.length) return blocked.map(([t, d]) => `${name} at threads = ${t}: ${d}`);
    const [first, ...rest] = Object.entries(byThreads);
    return rest.filter(([, d]) => d !== first[1]).map(([t, d]) => `${name}: threads = ${t} wrote ${d.slice(0, 16)}…, threads = ${first[0]} wrote ${first[1].slice(0, 16)}…`);
  });
}
