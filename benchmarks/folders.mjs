import { mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const tempFolder = (prefix) => realpathSync(mkdtempSync(join(tmpdir(), prefix)));

export function stamp(folder, manifest, digestOf) {
  const file = join(folder, 'deepbuild.json');
  writeFileSync(file, JSON.stringify(manifest));
  manifest.digest = digestOf(folder);
  writeFileSync(file, JSON.stringify(manifest));
}
