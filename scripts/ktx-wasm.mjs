import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const KTX = { url: 'https://github.com/KhronosGroup/KTX-Software.git', tag: 'v4.4.2', commit: '4d6fc70eaf62ad0558e63e8d97eb9766118327a6' };
const outs = ['packages/jobs/engine/ktx', 'packages/jobs/engine/check'].map((d) => join(root, d));

const run = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) {
    console.error(`${cmd} ${args.join(' ')} failed:\n${(r.error?.message ?? `${r.stdout}\n${r.stderr}`).slice(-4000)}`);
    process.exit(1);
  }
  return r.stdout.trim();
};

const work = mkdtempSync(join(tmpdir(), 'ktx-wasm-'));
try {
  const src = join(work, 'src');
  const build = join(work, 'build');
  mkdirSync(src);
  run('git', ['init', '--quiet'], src);
  run('git', ['fetch', '--quiet', '--depth', '1', KTX.url, `refs/tags/${KTX.tag}`], src);
  run('git', ['checkout', '--quiet', 'FETCH_HEAD'], src);
  if (run('git', ['rev-parse', 'HEAD'], src) !== KTX.commit) throw Error(`KTX-Software ${KTX.tag} isn't the commit ${KTX.commit}`);
  const lists = join(src, 'CMakeLists.txt');
  const gate = '"NOT APPLE_LOCKED_OS;NOT ANDROID;NOT EMSCRIPTEN"';
  const text = readFileSync(lists, 'utf8');
  if (!text.includes(gate)) throw Error('KTX-Software\'s CMakeLists.txt no longer gates its tools on EMSCRIPTEN');
  writeFileSync(lists, text.replace(gate, '"NOT APPLE_LOCKED_OS;NOT ANDROID"'));
  const link = ['-sMODULARIZE=1', '-sEXPORT_NAME=createKtx', '-sINVOKE_RUN=0', '-sEXIT_RUNTIME=0', '-fexceptions', '-sEXPORTED_FUNCTIONS=_main,_fflush', '-sEXPORTED_RUNTIME_METHODS=FS,callMain', '-sALLOW_MEMORY_GROWTH=1', '-sENVIRONMENT=node', '-sFORCE_FILESYSTEM=1'].join(' ');
  run('emcmake', ['cmake', '-S', src, '-B', build, '-G', 'Ninja', '-DCMAKE_BUILD_TYPE=Release', '-DKTX_FEATURE_TESTS=OFF', '-DKTX_FEATURE_DOC=OFF', '-DKTX_FEATURE_GL_UPLOAD=OFF', '-DKTX_FEATURE_ETC_UNPACK=OFF', '-DBASISU_SUPPORT_SSE=OFF', '-DBASISU_SUPPORT_OPENCL=OFF',
    `-DCMAKE_CXX_FLAGS=-include stdlib.h -fexceptions -ffile-prefix-map=${work}=/ktx-wasm`, `-DCMAKE_C_FLAGS=-fexceptions -ffile-prefix-map=${work}=/ktx-wasm`, `-DCMAKE_EXE_LINKER_FLAGS=${link}`], work);
  run('ninja', ['-C', build, 'ktxtools'], work);
  const notice = [
    `ktx.cjs and ktx.wasm are KTX-Software's ktx command line, built to WebAssembly by scripts/ktx-wasm.mjs from ${KTX.url} at ${KTX.tag} (commit ${KTX.commit}), with its tools enabled for emscripten and ETC unpacking left out. The source of every file below is at that commit.`,
    readFileSync(join(src, 'LICENSE.md'), 'utf8'),
    ...['Apache-2.0', 'MIT', 'Zlib', 'BSD-2-Clause', 'BSD-3-Clause', 'BSL-1.0', 'LicenseRef-fmt'].map((l) => `${l}\n\n${readFileSync(join(src, 'LICENSES', `${l}.txt`), 'utf8')}`),
  ].join('\n\n');
  for (const out of outs) {
    copyFileSync(join(build, 'tools/ktx/ktx.js'), join(out, 'ktx.cjs'));
    copyFileSync(join(build, 'tools/ktx/ktx.wasm'), join(out, 'ktx.wasm'));
    writeFileSync(join(out, 'ktx-NOTICE.txt'), notice);
    console.log(`${join(out, 'ktx.wasm')} ${statSync(join(out, 'ktx.wasm')).size} bytes`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
