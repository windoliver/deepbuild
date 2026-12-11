import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { canonicalize, sha256Hex, type JsonValue } from '@deepbuild/contracts';
import { readPack } from '../src/packs.js';

it("a release pack's digest is the SHA-256 of its manifest's JCS text, each local asset's bytes in it as hex", () => {
  const shipped = fileURLToPath(new URL('../../../packs/', import.meta.url));
  const folders = readdirSync(shipped).filter((name) => existsSync(join(shipped, name, 'pack.json')));
  expect(folders.length, 'the release ships packs').toBeGreaterThan(0);
  for (const folder of folders) {
    const pack = readPack(join(shipped, folder), true);
    expect(pack.digest, folder).toBe(sha256Hex(canonicalize(pack.manifest as JsonValue)));
  }
});
