import { beforeAll, describe, expect, it } from 'vitest';
import {
  AC, APPLIED, KINDS, OTHER_PICTURE, OWN_PICTURE, PATCH_IN_HELD_LOOK, REFUSED_OVER_ROLE, RENDER_BACK_IN_HELD_LOOK,
  buildDeepShow, fillInARoleItsLookLacks, renameAfterALookWithoutItsRole, renderBackAfterAnotherLook, showOfALooklessDocument, type Kind,
} from './helpers.ts';

const T = 60 * 60_000;
const ofEachKind = <R>(read: (kind: Kind) => R): Record<string, R> => Object.fromEntries(KINDS.map((kind) => [kind, read(kind)]));
const beforeAndAfterAPatch = (planted?: string): Record<string, string> =>
  ({ 'before a patch': renderBackAfterAnotherLook(false, planted), 'after a patch': renderBackAfterAnotherLook(true, planted) });

beforeAll(buildDeepShow, T);

describe('#5728 a patch and a render-back use the look of their own document', () => {
  it(`${AC.applied}: a flat document and a 3D one, each with a leaf in a role only its own look has, take a patch to the leaf's name, and its dry run, after another document was shown in a look without the role`, () => {
    expect(ofEachKind((kind) => renameAfterALookWithoutItsRole(kind))).toEqual(ofEachKind(() => ({ dryRun: APPLIED, patch: APPLIED })));
  }, T);

  it(`${AC.refused}: a patch that fills the leaf in a role its document's look lacks is refused over that role after a document whose look has the role was shown, flat and 3D`, () => {
    expect(ofEachKind((kind) => fillInARoleItsLookLacks(kind))).toEqual(ofEachKind(() => REFUSED_OVER_ROLE));
  }, T);

  it(`${AC.renderBack}: with two flat documents in looks that give one role two colors, a render-back of the first has the snapshot it has with the second never shown, before a patch to it and after one`, () => {
    expect(beforeAndAfterAPatch()).toEqual({ 'before a patch': OWN_PICTURE, 'after a patch': OWN_PICTURE });
  }, T);

  it(`${AC.twins}: planted, a patch checked in the look the hub holds fails the first two criteria: the rename is refused over the leaf's role and the role the look lacks is applied, flat and 3D`, () => {
    expect(ofEachKind((kind) => renameAfterALookWithoutItsRole(kind, PATCH_IN_HELD_LOOK))).toEqual(ofEachKind(() => ({ dryRun: REFUSED_OVER_ROLE, patch: REFUSED_OVER_ROLE })));
    expect(ofEachKind((kind) => fillInARoleItsLookLacks(kind, PATCH_IN_HELD_LOOK))).toEqual(ofEachKind(() => APPLIED));
  }, T);

  it(`${AC.twins}: planted, a flat render-back drawn in the look the hub holds fails the third criterion: it has the picture of the second document's look, before a patch and after one`, () => {
    expect(beforeAndAfterAPatch(RENDER_BACK_IN_HELD_LOOK)).toEqual({ 'before a patch': OTHER_PICTURE, 'after a patch': OTHER_PICTURE });
  }, T);

  it('scope: after a patch to a document with a look of its own and a render-back of it, flat and 3D, a document that names no look is shown as it is without those two calls: the same outcome, issues and snapshot', () => {
    const without = ofEachKind((kind) => showOfALooklessDocument(kind, false));
    expect(Object.values(without).map(({ outcome, snapshot }) => [outcome, typeof snapshot]), 'the document that names no look is drawn').toEqual(KINDS.map(() => ['presented', 'string']));
    expect(ofEachKind((kind) => showOfALooklessDocument(kind, true))).toEqual(without);
  }, T);
});
