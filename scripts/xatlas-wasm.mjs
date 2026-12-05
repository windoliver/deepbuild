import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const here = join(root, 'scripts/xatlas-wasm');
const XATLAS = { url: 'https://github.com/jpcy/xatlas.git', commit: 'f700c7790aaa030e794b52ba7791a05c085faf0c' };
const out = join(root, 'packages/jobs/unwrap/xatlas');

const run = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) {
    console.error(`${cmd} ${args.join(' ')} failed:\n${(r.error?.message ?? `${r.stdout}\n${r.stderr}`).slice(-4000)}`);
    process.exit(1);
  }
  return r.stdout.trim();
};

const work = mkdtempSync(join(tmpdir(), 'xatlas-wasm-'));
try {
  const src = join(work, 'xatlas');
  mkdirSync(src);
  run('git', ['init', '--quiet'], src);
  run('git', ['fetch', '--quiet', '--depth', '1', XATLAS.url, XATLAS.commit], src);
  run('git', ['checkout', '--quiet', 'FETCH_HEAD'], src);
  if (run('git', ['rev-parse', 'HEAD'], src) !== XATLAS.commit) throw Error(`xatlas isn't the commit ${XATLAS.commit}`);
  run('em++', [
    '-O3', '-std=c++17', '-ffp-contract=off', '-fno-fast-math', '-DNDEBUG', '-DXA_MULTITHREADED=0', '-include', 'stdlib.h', `-ffile-prefix-map=${work}=/xatlas-wasm`, `-ffile-prefix-map=${here}=/xatlas-wasm/deepbuild`,
    '-sMODULARIZE=1', '-sEXPORT_NAME=createXatlas', '-sALLOW_MEMORY_GROWTH=1', '-sENVIRONMENT=node', '-sFILESYSTEM=0',
    '-sEXPORTED_FUNCTIONS=_unwrap,_malloc,_free', '-sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAPU32,HEAPF32',
    `-I${join(src, 'source/xatlas')}`, join(here, 'bind.cpp'), join(src, 'source/xatlas/xatlas.cpp'),
    '-o', join(work, 'xatlas.cjs'),
  ], work);
  for (const f of ['xatlas.cjs', 'xatlas.wasm']) {
    copyFileSync(join(work, f), join(out, f));
    console.log(`${join(out, f)} ${statSync(join(out, f)).size} bytes`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
