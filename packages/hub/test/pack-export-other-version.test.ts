import { join } from 'node:path';
import { beforeAll, expect, it } from 'vitest';
import { exportStill, pictureDoc } from '../../../tests/acceptance/1820/export-redraft/world.ts';
import { addAsset, CC0, installOrBlock, LICENSE_TEXT, scopedWorld, writePack } from '../../../tests/acceptance/1820-redraft-3525/export-redraft/world.ts';
import { fetchAfterOneYes } from '../../../tests/acceptance/1820-redraft-5390/helpers.ts';
import { at, BLUE_PNG, PACK, PATH, RED_PNG, said, sha, V1, V2, type Scoped } from '../../../tests/acceptance/4791/world.ts';
let w: Scoped;
const tiles = [{ version: V1, tag: 'tiles1', a: { path: PATH, body: RED_PNG, license: CC0, licenseText: LICENSE_TEXT.cc0 } }, { version: V2, tag: 'tiles2', a: { path: PATH, body: BLUE_PNG, license: CC0, licenseText: LICENSE_TEXT.cc0 } }];
beforeAll(async () => {
  w = await scopedWorld();
  for (const t of tiles) addAsset(w.srv, PACK, t.version, t.a, t.tag);
  for (const t of tiles) await installOrBlock(w, writePack(join(w.tmp, t.tag), w.srv, PACK, t.version, [{ a: t.a, tag: t.tag }]));
  for (const t of tiles) expect((await fetchAfterOneYes(w, { op: 'fetch', pack: at(t.version), asset: PATH })).value.status).toBe('fetched');
}, 600_000);
it('#4791 a v1 document whose scene3d picture names an asset only v2 lists exports nothing and names the asset and v2', async () => {
  const doc = pictureDoc(at(V1), sha(BLUE_PNG));
  doc.items = { pic: { id: 'pic', kind: 'mark.image@1', layer: 'main', name: 'Pack picture', order: 'a1', params: { asset: sha(BLUE_PNG), alt: 'A solid color', size: [64, 64] } } };
  const r = await exportStill(w, doc);
  expect(r.code, said(r)).not.toBe(0);
  expect(r.png, said(r)).toBeUndefined();
  expect(r.stderr, said(r)).toContain(sha(BLUE_PNG));
  expect(r.stderr, said(r)).toContain(at(V2));
}, 600_000);
