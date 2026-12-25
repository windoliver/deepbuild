import { describe, expect, it } from 'vitest';
import { morphedBar, skinnedBar } from './bending.ts';
import { TIMEOUT, bandsDrawn, deepShow, deepShowAdmits, doesNotBend, failsNaming, none, notPresented, requireMetal, useDir, usePrograms, view3d, view3dAdmits, type Bending } from './helpers.ts';

const AC4 = 'AC4 #289.a74354c1';
const ITEMS: Bending[] = [{ id: 'arm', glb: skinnedBar() }, { id: 'fin', glb: morphedBar() }];
const program = usePrograms();
const dir = useDir();

describe(`${AC4} a proxy band on an item that bends`, () => {
  it(`${AC4} on the skinned arm and on the morphed fin is refused by view3d and by deep_show at the item's lod, and without the band each is presented and drawn bending`, () => {
    requireMetal();
    const [gpu, show, out] = [program('deep-gpu'), program('deep-show'), dir()];
    none(ITEMS.flatMap((item) => [...notPresented(deepShow(show, out, item, 'no band'), item), ...doesNotBend(view3d(gpu, out, item, 'no band'), item)]), 'the items without the band');
    none(ITEMS.flatMap((item) => [...view3dAdmits(view3d(gpu, out, item, 'proxy band'), item), ...deepShowAdmits(deepShow(show, out, item, 'proxy band'), item)]), 'the items with a proxy band');
  }, TIMEOUT);

  it(`${AC4} the planted twin admits_posed_proxy admits the band on each and draws a proxy that stays straight while the item bends, and fails naming the item`, () => {
    requireMetal();
    const [gpu, out] = [program('deep-gpu'), dir()];
    for (const item of ITEMS) {
      none(doesNotBend(view3d(gpu, out, item, 'no band'), item), `${item.id} without the band`);
      const planted = view3d(gpu, out, item, 'proxy band', 'admits_posed_proxy');
      expect(bandsDrawn(planted, item), `${item.id} is drawn by its proxy straight and bent`).toEqual([['proxy'], ['proxy']]);
      failsNaming(view3dAdmits(planted, item), item.id, 'the refusal under admits_posed_proxy');
      failsNaming(doesNotBend(planted, item), item.id, 'the bend under admits_posed_proxy');
    }
  }, TIMEOUT);
});
