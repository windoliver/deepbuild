import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripRust } from './rust-source.mjs';

const MAKES = /\.\s*(create_texture|create_texture_with_data|create_sampler)\s*\(/g;
const RAW_DEVICE = /&\s*(?:'\w+\s+)?(?:mut\s+)?wgpu::Device\b|:\s*wgpu::Device\b|->\s*wgpu::Device\b/g;
const COUNTED = 'crates/deep-gpu/src/counted.rs';

const at = process.argv.indexOf('--root');
if (at !== -1 && (!process.argv[at + 1] || process.argv[at + 1].startsWith('--'))) {
  console.log('BLOCKED counted texture: --root takes a folder\n  Fix: node scripts/counted-texture-lint.mjs [--root <checkout>]');
  process.exit(2);
}
const root = at === -1 ? fileURLToPath(new URL('../', import.meta.url)) : process.argv[at + 1];

const rustFiles = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? rustFiles(path) : name.endsWith('.rs') ? [path] : [];
});

const crates = join(root, 'crates');
const sources = (existsSync(crates) ? readdirSync(crates) : [])
  .flatMap((crate) => ['src', 'tests'].map((dir) => join(crates, crate, dir)))
  .filter((dir) => existsSync(dir) && statSync(dir).isDirectory());

function bodyAround(code, index) {
  const fns = [...code.slice(0, index).matchAll(/\bfn\s+\w+/g)];
  const start = fns.length ? fns.at(-1).index : 0;
  const open = code.indexOf('{', start);
  if (open < 0 || open > index) return [start, code.length];
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}' && --depth === 0) return [start, i + 1];
  }
  return [start, code.length];
}

const lineOf = (code, index) => code.slice(0, index).split('\n').length;

const findings = new Set();
for (const file of sources.flatMap(rustFiles).sort()) {
  const path = relative(root, file).replaceAll('\\', '/');
  if (path === COUNTED) continue;
  const code = stripRust(readFileSync(file, 'utf8'));
  for (const made of code.matchAll(MAKES)) {
    const [from, to] = bodyAround(code, made.index);
    for (const raw of code.slice(from, to).matchAll(RAW_DEVICE)) {
      findings.add(`FAIL counted texture: ${path}:${lineOf(code, from + raw.index)}: a ${made[1]} call at line ${lineOf(code, made.index)} can reach wgpu's own device here, around the device's count of textures and samplers\n  Fix: take the app's device as deep_gpu::counted::Wgpu (or deep_gpu::device::Device) and make the texture or sampler through it`);
    }
  }
}
for (const line of findings) console.log(line);
if (!findings.size) console.log('PASS counted texture: every texture and sampler under crates/*/src and crates/*/tests is made through deep_gpu::counted::Wgpu');
process.exitCode = findings.size ? 1 : 0;
