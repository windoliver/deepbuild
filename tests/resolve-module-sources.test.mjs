import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import fc from 'fast-check';
import { resolveModule } from '../scripts/proof-change.mjs';

const SOURCES = { '.js': ['.ts', '.tsx'], '.mjs': ['.mts'], '.cjs': ['.cts'], '.jsx': ['.tsx'] };
const base = fc.stringMatching(/^[a-z][a-z0-9-]{0,8}$/).map((name) => `src/${name}`);

function inRoot(files, read) {
  const root = mkdtempSync(join(tmpdir(), 'resolve-module-'));
  try {
    mkdirSync(join(root, 'src'));
    for (const file of files) writeFileSync(join(root, file), '');
    return read(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('a script name resolves to itself when it exists, else to its first TypeScript source that exists, else to itself', () => {
  const extension = fc.constantFrom(...Object.keys(SOURCES));
  const present = fc.record({ written: fc.boolean(), sources: fc.array(fc.boolean(), { minLength: 2, maxLength: 2 }) });
  fc.assert(fc.property(base, extension, present, (stem, ext, { written, sources }) => {
    const path = stem + ext;
    const made = SOURCES[ext].filter((_, at) => sources[at]).map((source) => stem + source);
    const files = [...(written ? [path] : []), ...made];
    const expected = written ? path : made[0] ?? path;
    assert.equal(inRoot(files, (root) => resolveModule(root, null, path)), expected);
  }), { includeErrorInReport: true });
});

test('a name whose extension only looks like a script one resolves to itself without throwing', () => {
  const extension = fc.constantFrom('.mjsx', '.cjsx', '.jsxx', '.mjs.map', '.json', '.tsx', '.jsx.d');
  fc.assert(fc.property(base, extension, (stem, ext) => {
    assert.equal(inRoot([], (root) => resolveModule(root, null, stem + ext)), stem + ext);
  }), { includeErrorInReport: true });
});
