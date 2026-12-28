import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, none, toolFiles } from '../220/helpers.ts';
import { AC, KB, TIMEOUT, leased, repositoryFiles, retiredNamesIn, tail, toolFolderWasmBytes } from './helpers.ts';

const LIMIT_BYTES = 400 * KB;

describe(`${AC[1]} typst, typst-layout, mitex*, hayro* and ttf-parser are gone, and deep-typeset's WebAssembly is under 400 KB`, () => {
  it(`${AC[1]} no Cargo.toml and no Cargo.lock of the repository names typst, typst-layout, a mitex* or hayro* crate, or ttf-parser`, () => {
    const cargoFiles = repositoryFiles().filter((p) => basename(p) === 'Cargo.toml' || basename(p) === 'Cargo.lock');
    expect(cargoFiles.length, 'the repository has Cargo files to read').toBeGreaterThan(0);
    const named = cargoFiles.flatMap((p) => {
      const names = retiredNamesIn(p, readFileSync(join(REPO, p), 'utf8'));
      return names.length ? [`${p}: ${names.join(', ')}`] : [];
    });
    none(named, `Cargo files that still name a retired crate (${named.length} of ${cargoFiles.length})`);
  });

  it(`${AC[1]} the typeset tool's WebAssembly is under 400 KB (409,600 bytes) and is what node scripts/typeset-wasm.mjs builds`, async () => {
    const files = await toolFiles();
    const wasm = toolFolderWasmBytes(files.dir);
    expect(wasm.files.length, `the typeset tool's folder holds its WebAssembly: ${files.dir}`).toBeGreaterThan(0);
    expect(wasm.bytes, `the tool's WebAssembly (${wasm.files.join(', ')}) is ${wasm.bytes.toLocaleString('en-US')} bytes, not under 400 KB (${LIMIT_BYTES.toLocaleString('en-US')} bytes)`).toBeLessThan(LIMIT_BYTES);
    const check = leased([process.execPath, join(REPO, 'scripts', 'typeset-wasm.mjs'), '--check']);
    expect(check.status, `scripts/lease node scripts/typeset-wasm.mjs --check: the committed WebAssembly is what deep-typeset's build writes: ${tail(check)}`).toBe(0);
  }, TIMEOUT);
});
