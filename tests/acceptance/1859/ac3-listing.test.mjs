import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { AC, HERE, probe, shown } from './helpers.mjs';

// The merge base's vector@1, as the probe printed it there (README.md, AC3).
const base = JSON.parse(readFileSync(join(HERE, 'base-listing.json'), 'utf8'));

test(`${AC.ac3} vector@1's kinds listing and interface digest equal the merge base's`, { timeout: 3_600_000 }, () => {
  const now = probe('listing');
  const names = (kind) => kind.versions.flatMap((v) => v.params.map((p) => `${v.major}:${p.name}`));
  const was = names(base.kind), is = names(now.kind);
  const dropped = was.filter((n) => !is.includes(n)).map((n) => n.split(':')[1]);
  const added = is.filter((n) => !was.includes(n)).map((n) => n.split(':')[1]);
  assert.deepEqual({ dropped, added }, { dropped: [], added: [] }, `vector@1's params differ from the merge base's: dropped ${shown(dropped)}, added ${shown(added)}`);
  assert.deepEqual(now.kind, base.kind, `vector@1's listing entry differs from the merge base's`);
  assert.equal(now.interface.name, base.interface.name, 'the vector module implements vector@1');
  assert.equal(now.interface.digest, base.interface.digest, `vector@1's interface digest is the merge base's`);
});
