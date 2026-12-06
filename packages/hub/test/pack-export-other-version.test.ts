import { beforeAll, expect, it } from 'vitest';
import { exportStill, pictureDoc } from '../../../tests/acceptance/1820/export-redraft/world.ts';
import { at, BLUE_PNG, said, sha, tilesWorld, V1, V2, type Scoped } from '../../../tests/acceptance/4791/world.ts';
let w: Scoped;
beforeAll(async () => { w = await tilesWorld(); }, 600_000);
it('#4791 a v1 document whose scene3d picture names an asset only v2 lists exports nothing and names the asset and v2', async () => {
  const doc = pictureDoc(at(V1), sha(BLUE_PNG));
  doc.items = { pic: { id: 'pic', kind: 'mark.image@1', layer: 'main', name: 'Pack picture', order: 'a1', params: { asset: sha(BLUE_PNG), alt: 'A solid color', size: [64, 64] } } };
  const r = await exportStill(w, doc);
  expect(r.code, said(r)).not.toBe(0);
  expect(r.png, said(r)).toBeUndefined();
  expect(r.stderr, said(r)).toContain(sha(BLUE_PNG));
  expect(r.stderr, said(r)).toContain(at(V2));
}, 600_000);
