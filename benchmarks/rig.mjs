import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-scene3d-render', '--example', 'rig_duck'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
if (built.status !== 0) throw Error(`cargo build --release -p deep-scene3d-render --example rig_duck exited ${built.status}`);
const bin = join(process.env.CARGO_TARGET_DIR ?? join(root, 'target'), 'release', 'examples', 'rig_duck');
const duck = readFileSync(join(root, 'tests', 'acceptance', '1729', 'fixtures', 'Duck.glb'));
const runs = [];
for (let k = 0; k < 5; k++) {
  const start = performance.now();
  const run = spawnSync(bin, [], { input: duck, encoding: 'utf8' });
  if (run.status !== 0) throw Error(`rig_duck exited ${run.status}: ${run.stderr.slice(-2000)}`);
  runs.push(performance.now() - start);
}
runs.sort((a, b) => a - b);
console.log(JSON.stringify({ rig_duck_ms: Math.round(runs[2] * 10) / 10 }));
