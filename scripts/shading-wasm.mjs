import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildModule, place, remapMachinePaths, root } from './wasm-build.mjs';

remapMachinePaths();
const built = buildModule('deep-shading-job');
for (const plugin of ['engine', 'asset-tools', 'unwrap']) {
  const dir = `packages/jobs/${plugin}/check`;
  for (const f of ['shading.mjs', 'shading.d.mts']) copyFileSync(join(root, 'scripts/shading-wasm', f), join(root, dir, f));
  place(built, `${dir}/shading.wasm`);
}
