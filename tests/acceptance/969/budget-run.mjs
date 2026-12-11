import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const plugin = join(fileURLToPath(new URL('../../../', import.meta.url)), 'packages', 'jobs', 'asset-tools');
const tools = [];
const deep = new Proxy({}, { get: (_t, n) => (n === 'then' ? undefined : n === 'registerJobTool' ? async (kind, d) => { tools.push({ kind, run: d?.run }); } : async () => undefined) });
await (await import(pathToFileURL(join(plugin, 'index.ts')).href)).default(deep);
const run = tools.find((t) => t.kind === 'erode')?.run;
if (!run?.dir || !run.entry) {
  console.error('packages/jobs/asset-tools registers no erode tool with run {dir, entry}');
  process.exit(1);
}
const from = {
  id: 'ground', name: 'ground', order: 'a0000', kind: 'plate@1',
  params: { terrain: { height: '200 - 0.3 * (abs(position.x) + abs(position.z)) + 0.15 * abs(position.x - position.z) + 6 * abs(position.x / 32 - floor(position.x / 32) - 0.5)', size: [1024, 1024], spacing: 1, tile: 64, lod_levels: 1 } },
};
const params = {
  fluvial: { k: 1e-4, m: 0.5, uplift: 0.0005, dt: 1000, steps: 100 },
  thermal: { talus: 35, rate: 0.5, steps: 50 },
  droplets: { count: 200_000, seed: 969, capacity: 4, erode: 0.3, deposit: 0.3, evaporate: 0.01, radius: 3 },
};
const input = JSON.stringify({ params, inputs: { from: Buffer.from(JSON.stringify(from)).toString('base64') } });
const r = spawnSync(process.execPath, [join(plugin, run.dir, run.entry)], { cwd: join(plugin, run.dir), input, encoding: 'utf8', maxBuffer: 1 << 30, env: { ...process.env, DEEP_TARGET_TRIPLE: `${process.arch}-${process.platform}` } });
const answer = JSON.parse((r.stdout ?? '').trim().split('\n').pop() || '{}');
if (r.status !== 0 || !answer.outputs?.height) {
  console.error(`erode on 1,025 × 1,025 samples wrote no height: exit ${r.status}, ${String(answer.refused ?? r.stderr).slice(-800)}`);
  process.exit(1);
}
