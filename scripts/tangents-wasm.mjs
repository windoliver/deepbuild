import { spawnSync } from 'node:child_process';
import { copyFileSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TARGET, buildModule, env, remapMachinePaths, root } from './wasm-build.mjs';

remapMachinePaths();
const out = join(root, 'packages/jobs/engine/tangents/mikktspace.wasm');
copyFileSync(buildModule('deep-tangents'), out);
const metadata = spawnSync('cargo', ['metadata', '--locked', '--format-version', '1', '--filter-platform', TARGET], { cwd: root, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
if (metadata.status !== 0) {
  console.error(`cargo metadata failed:\n${metadata.stderr.slice(-4000)}`);
  process.exit(1);
}
const licensed = ['mikktspace', 'glam'].map((name) => {
  const crate = JSON.parse(metadata.stdout).packages.find((p) => p.name === name && (name !== 'glam' || p.version.startsWith('0.33.')));
  return `${name} ${crate.version} (${crate.repository}), under ${crate.license}; its MIT license:\n\n${readFileSync(join(crate.manifest_path, '..', 'LICENSE-MIT'), 'utf8')}`;
});
writeFileSync(join(root, 'packages/jobs/engine/tangents/mikktspace-NOTICE.txt'), `mikktspace.wasm is crates/deep-tangents built to WebAssembly by scripts/tangents-wasm.mjs, with the crates below linked in.\n\n${licensed.join('\n\n')}`);
console.log(`${out} ${statSync(out).size} bytes`);
