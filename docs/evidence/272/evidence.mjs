import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { navigate } from '../../../packages/jobs/asset-tools/nav/navigate.mjs';

const [proof, physicsBin, exportDir] = process.argv.slice(2);
const here = new URL('.', import.meta.url).pathname;
const sha = (b) => createHash('sha256').update(b).digest('hex');
const read = (name) => ({ params: JSON.parse(readFileSync(join(proof, `${name}.params.json`), 'utf8')), from: readFileSync(join(proof, `${name}.from.json`)) });
const bake = (name, plant, params) => { const j = read(name); return navigate(params ?? j.params, { from: j.from }, plant); };

mkdirSync(join(here, 'levels'), { recursive: true });
const linux = JSON.parse(readFileSync(join(exportDir, 'jobs.json'), 'utf8')).outputs;
const rows = ['pier', 'patch', 'box', 'kinds'].map((name) => {
  const j = read(name);
  writeFileSync(join(here, 'levels', `${name}.world.json`), j.from);
  writeFileSync(join(here, 'levels', `${name}.params.json`), `${JSON.stringify(j.params, null, 2)}\n`);
  const out = bake(name);
  const x64 = linux.find((o) => o.outputs.graph === sha(out.graph));
  return { level: name, world: sha(j.from), graph: sha(out.graph), shapes: sha(out.shapes), linux_x64: x64 ? { graph: x64.outputs.graph, shapes: x64.outputs.shapes } : null };
});

const nodes = (g) => {
  const tags = g.readUInt32LE(72);
  let at = 76 + 32 * tags;
  const out = [];
  for (let n = 0; n < g.readUInt32LE(64); n++, at += 16) out.push({ node: n, floor: g.readFloatLE(at), x: (g.readInt32LE(at + 4) + 0.5) * 0.25, z: (g.readInt32LE(at + 8) + 0.5) * 0.25, tags: g.readUInt32LE(at + 12) });
  return out;
};
const onPier = (n) => n.floor === 0 && n.x > 10 && n.x < 14 && n.z > 4 && n.z < 24;
const pier = nodes(bake('pier').graph).filter(onPier);
const tagged = (g, keep) => nodes(g).filter((n) => n.tags & 1).filter(keep);
const plants = {
  near_drop_any_distance: tagged(bake('pier', 'near_drop_any_distance').graph, onPier).filter((n) => 14 - n.x > 1.2).slice(0, 1),
  near_drop_ignores_floor_below: tagged(bake('pier', 'near_drop_ignores_floor_below').graph, onPier).filter((n) => 14 - n.x > 1.2).slice(0, 1),
  inside_plan_only: tagged(bake('patch', 'inside_plan_only').graph, (n) => n.floor > 1).slice(0, 1),
};

const box = read('box');
const real = bake('box').shapes;
const copy = bake('box', 'copy_box_moved').shapes;
const moved = JSON.parse(box.from);
moved.bodies.crate_a.pose.pos[0] += 1;
const movedGraph = navigate(box.params, { from: Buffer.from(JSON.stringify(moved)) }).graph;
const piece = (asset) => ({ items: { level_bot: { kind: 'logic@1', params: { assets: [sha(asset)] } } } });
const call = (world, graph, asset, names) => ({ call: 'reach', world, graph: graph.toString('base64'), starts: [[1.125, 0, 1.125]], goals: [[10.875, 0, 10.875]], level: { asset: asset.toString('base64'), logic: 'level_bot' }, piece: piece(names) });
const calls = [call(JSON.parse(box.from), bake('box').graph, real, real), call(JSON.parse(box.from), bake('box').graph, real, copy), call(moved, movedGraph, real, real)];
const run = spawnSync(physicsBin, [], { input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8' });
const [names, copied, stale] = run.stdout.trim().split('\n').map((l) => { const r = JSON.parse(l); delete r.ms; return r; });

writeFileSync(join(here, 'proof.json'), `${JSON.stringify({ levels: rows, pier_tags: pier.filter((n) => n.tags & 1).length, pier_nodes: pier.length, plants, level: { asset: sha(real), copy: sha(copy), names, copied, stale } }, null, 2)}\n`);
