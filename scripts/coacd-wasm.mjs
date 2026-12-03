import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const here = join(root, 'scripts/coacd-wasm');
const COACD = { url: 'https://github.com/SarahWeiii/CoACD.git', tag: '1.0.11', commit: 'b678aa0802996fa03e1ec0e68bd05acf8cd20cf9' };
const CDT = { commit: 'ec03b309fd18102ab1da069f2edf3b37be5d1fb3' };
const out = join(root, 'packages/jobs/asset-tools/mesh');

const run = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) {
    console.error(`${cmd} ${args.join(' ')} failed:\n${(r.error?.message ?? `${r.stdout}\n${r.stderr}`).slice(-4000)}`);
    process.exit(1);
  }
  return r.stdout.trim();
};

const work = mkdtempSync(join(tmpdir(), 'coacd-wasm-'));
try {
  const src = join(work, 'coacd');
  run('git', ['clone', '--quiet', '--depth', '1', '--branch', COACD.tag, COACD.url, src], work);
  if (run('git', ['rev-parse', 'HEAD'], src) !== COACD.commit) throw Error(`CoACD ${COACD.tag} is no longer the commit ${COACD.commit}`);
  run('git', ['submodule', 'update', '--init', '--depth', '1', '3rd/cdt'], src);
  if (run('git', ['rev-parse', 'HEAD'], join(src, '3rd/cdt')) !== CDT.commit) throw Error(`CDT is no longer the commit ${CDT.commit}`);
  copyFileSync(join(here, 'sobol.h'), join(src, 'src/sobol.h'));
  rmSync(join(src, 'src/sobol.cpp'));
  const sources = ['bvh', 'clip', 'cost', 'io', 'logger', 'mcts', 'model_obj', 'process', 'shape', 'btConvexHull/btAlignedAllocator', 'btConvexHull/btConvexHullComputer', 'quickhull/QuickHull']
    .map((f) => join(src, 'src', `${f}.cpp`));
  if (!sources.every((f) => existsSync(f))) throw Error('CoACD lacks a source file this build compiles');
  run('em++', [
    '-O3', '-std=c++20', '-ffp-contract=off', '-fno-fast-math', '-DNDEBUG', `-ffile-prefix-map=${work}=/coacd-wasm`, `-ffile-prefix-map=${here}=/coacd-wasm/deepbuild`, '--bind',
    '-sMODULARIZE=1', '-sEXPORT_NAME=createCoACD', '-sALLOW_MEMORY_GROWTH=1', '-sINITIAL_MEMORY=67108864', '-sENVIRONMENT=node',
    '-sSINGLE_FILE=0', '-sDISABLE_EXCEPTION_CATCHING=0', '-sFILESYSTEM=0',
    `-I${join(src, 'public')}`, `-I${join(src, 'src')}`, `-I${join(src, '3rd/cdt/CDT/include')}`,
    '-DWITH_3RD_PARTY_LIBS=0', '-DDISABLE_SPDLOG',
    join(here, 'bind.cpp'), join(here, 'sobol.cpp'), join(src, 'public/coacd.cpp'), ...sources,
    '-o', join(work, 'coacd.cjs'),
  ], work);
  for (const f of ['coacd.cjs', 'coacd.wasm']) {
    copyFileSync(join(work, f), join(out, f));
    console.log(`${join(out, f)} ${statSync(join(out, f)).size} bytes`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
