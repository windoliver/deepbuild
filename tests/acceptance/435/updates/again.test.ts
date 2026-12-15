import { describe, expect, it } from 'vitest';
import {
  AC, DOC, documentOf, gateV1, gateV2, importOf, none, proof, renderBackCall, requireMetal, seed, showCall, shown, shows, snapshotHash, storeHolds, sub,
  useBins, useDir, type Planted,
} from './helpers.ts';

const bins = useBins();
const dir = useDir();

function sameBytesFailures(planted?: Planted): string[] {
  const store = sub(dir(), planted ? `store-${planted}` : 'store');
  const v1 = seed(store, gateV1());
  const document = documentOf('A gate', 'gate', v1);
  const replies = shows(bins.show(), dir(), store, [showCall(DOC(1), document), showCall(DOC(1), document)], 'gate_v1.glb imported twice in a row', planted);
  const failures: string[] = [];
  const first = importOf(replies[0]!, 'gate', failures, 'the first import of gate_v1.glb');
  const second = importOf(replies[1]!, 'gate', failures, 'the second import of gate_v1.glb');
  proof(`gate_v1.glb twice${planted ? ` (planted ${planted})` : ''}`, {
    first: first ? { key: first.key, decoded: first.decoded } : null, second: second ? { key: second.key, decoded: second.decoded, compare: second.compare } : null,
  });
  if (!first || !second) return failures;
  if (typeof first.decoded !== 'number' || first.decoded <= 0) failures.push(`the first import of gate_v1.glb decodes ${shown(first.decoded)}, not its primitives`);
  if (second.decoded !== 0) failures.push(`the second import of the same bytes decodes ${shown(second.decoded)}, not nothing`);
  if (typeof first.key !== 'string' || first.key === '') failures.push(`the first import names no content key: ${shown(first.key)}`);
  else if (second.key !== first.key) failures.push(`the cache check: the second import's content key ${shown(second.key)} differs from the first's ${shown(first.key)}`);
  const empty = { added: [], removed: [], changed: [] };
  const compare = second.compare;
  if (compare === null || ['added', 'removed', 'changed'].some((k) => JSON.stringify(compare[k]) !== '[]')) failures.push(`the second import's compare is ${shown(compare)}, not ${JSON.stringify(empty)}`);
  return failures;
}

describe(`${AC[22]} importing the same bytes again is no update`, () => {
  it(`${AC[22]} the second import of gate_v1.glb decodes nothing, keeps the content key and compares empty; rekeys_every_import fails naming the key`, () => {
    requireMetal();
    none(sameBytesFailures(), 'the second import of the same bytes');
    const planted = sameBytesFailures('rekeys_every_import');
    expect(planted.some((f) => f.startsWith('the cache check') && f.includes('content key')), `the planted importer that re-keys every import fails the cache check, naming the key: ${planted.join('; ')}`).toBe(true);
  }, 1_800_000);
});

describe(`${AC[23]} the earlier asset and revision stay readable after an update`, () => {
  it(`${AC[23]} gate_v1.glb still reads by its hash and revision 1 renders back after the update as it did before, by hash`, () => {
    requireMetal();
    const store = sub(dir(), 'store');
    const v1 = seed(store, gateV1());
    const v2 = seed(store, gateV2());
    const replies = shows(bins.show(), dir(), store, [
      showCall(DOC(1), documentOf('A gate', 'gate', v1)),
      renderBackCall(DOC(1), 1),
      showCall(DOC(1), documentOf('A gate', 'gate', v2)),
      renderBackCall(DOC(1), 1),
      renderBackCall(DOC(1), 2),
    ], 'gate_v1.glb, a render-back, the update to gate_v2.glb and two render-backs');
    const failures: string[] = [];
    const update = importOf(replies[2]!, 'gate', failures, 'the show of gate_v2.glb');
    if (update && (update.sha256 !== v2 || update.compare === null)) failures.push(`the show of gate_v2.glb is not read as an update of gate: ${shown(replies[2]!['imports'] ?? null)}`);
    if (!storeHolds(store, v1)) failures.push(`gate_v1.glb no longer reads by its hash ${v1} from the evidence store`);
    const before = snapshotHash(replies[1]!);
    const after = snapshotHash(replies[3]!);
    const current = snapshotHash(replies[4]!);
    proof('render-back snapshot hashes: revision 1 before the update, revision 1 after it, revision 2', [before, after, current]);
    if (before === null) failures.push(`revision 1 doesn't render back before the update: ${shown(replies[1]!)}`);
    else {
      if (after !== before) failures.push(`revision 1 renders back after the update as ${shown(after)}, not ${before}, the snapshot taken before it: ${after === null ? shown(replies[3]!) : ''}`);
      if (current === before) failures.push(`revision 2 renders back as ${current}, the same as revision 1, so the update drew nothing new`);
    }
    none(failures, 'the earlier asset and revision after the update');
  }, 1_800_000);
});
