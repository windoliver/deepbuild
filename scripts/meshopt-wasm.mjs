import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const MESHOPT = { url: 'https://github.com/zeux/meshoptimizer.git', tag: 'v1.3', commit: '9e1f07b159d3cb777f1c67ed31fc11fd117986f4' };
const engine = join(root, 'packages/jobs/engine');

const run = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) {
    console.error(`${cmd} ${args.join(' ')} failed:\n${(r.error?.message ?? `${r.stdout}\n${r.stderr}`).slice(-4000)}`);
    process.exit(1);
  }
  return r.stdout.trim();
};

const work = mkdtempSync(join(tmpdir(), 'meshopt-wasm-'));
try {
  const src = join(work, 'meshoptimizer');
  mkdirSync(src);
  run('git', ['init', '--quiet'], src);
  run('git', ['fetch', '--quiet', '--depth', '1', MESHOPT.url, MESHOPT.commit], src);
  run('git', ['checkout', '--quiet', 'FETCH_HEAD'], src);
  if (run('git', ['rev-parse', 'HEAD'], src) !== MESHOPT.commit) throw Error(`meshoptimizer isn't the commit ${MESHOPT.commit}`);
  const library = readdirSync(join(src, 'src')).filter((f) => f.endsWith('.cpp')).sort().map((f) => join(src, 'src', f));
  const common = ['-O2', '-DNDEBUG', '-ffp-contract=off', '-fno-fast-math', '-include', 'stdlib.h', `-ffile-prefix-map=${work}=/meshopt-wasm`, '-sALLOW_MEMORY_GROWTH=1', '-sENVIRONMENT=node', '-sMODULARIZE=1'];
  run('em++', [...common, '-std=c++11', '-sEXPORT_NAME=createMeshopt', '-sFILESYSTEM=0',
    '-sEXPORTED_FUNCTIONS=_meshopt_simplify,_meshopt_simplifyWithAttributes,_malloc,_free', '-sEXPORTED_RUNTIME_METHODS=HEAPU8',
    ...library, '-o', join(work, 'meshopt.cjs')], work);
  const gltf = readdirSync(join(src, 'gltf')).filter((f) => f.endsWith('.cpp') && f !== 'wasistubs.cpp').sort().map((f) => join(src, 'gltf', f));
  run('em++', [...common, '-std=c++17', '-sEXPORT_NAME=createGltfpack', '-sINVOKE_RUN=0', '-sEXIT_RUNTIME=0', '-sFORCE_FILESYSTEM=1', '-sEXPORTED_RUNTIME_METHODS=FS,callMain',
    ...gltf, ...library, '-o', join(work, 'gltfpack.cjs')], work);
  const notice = (what) => `${what} built to WebAssembly by scripts/meshopt-wasm.mjs from meshoptimizer ${MESHOPT.tag} (${MESHOPT.url}, commit ${MESHOPT.commit}). The source of every file below is at that commit.\n\n${readFileSync(join(src, 'LICENSE.md'), 'utf8')}`;
  const place = [['meshopt', 'simplify', 'meshopt.cjs and meshopt.wasm are its simplifier,'], ['gltfpack', 'gltfpack', 'gltfpack.cjs and gltfpack.wasm are its gltfpack, with cgltf from its extern folder,']];
  for (const [name, dir, what] of place) {
    for (const f of [`${name}.cjs`, `${name}.wasm`]) copyFileSync(join(work, f), join(engine, dir, f));
    writeFileSync(join(engine, dir, `${name}-NOTICE.txt`), notice(what));
    console.log(`${join(engine, dir, `${name}.wasm`)} ${statSync(join(engine, dir, `${name}.wasm`)).size} bytes`);
  }
  const vendor = join(engine, 'check/vendor');
  mkdirSync(vendor, { recursive: true });
  copyFileSync(join(src, 'js/meshopt_decoder.mjs'), join(vendor, 'meshopt_decoder.mjs'));
  writeFileSync(join(vendor, 'meshopt-NOTICE.txt'), `meshopt_decoder.mjs is js/meshopt_decoder.mjs of meshoptimizer ${MESHOPT.tag} (${MESHOPT.url}, commit ${MESHOPT.commit}), its decoder with the WebAssembly it embeds as built upstream, copied unchanged by scripts/meshopt-wasm.mjs.\n\n${readFileSync(join(src, 'LICENSE.md'), 'utf8')}`);
  console.log(`${join(vendor, 'meshopt_decoder.mjs')} ${statSync(join(vendor, 'meshopt_decoder.mjs')).size} bytes`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
