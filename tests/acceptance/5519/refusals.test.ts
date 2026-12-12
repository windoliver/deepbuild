import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { failsNaming, none, refusalProblems, runShow, scenario, show, useDir, useShow } from '../433/helpers.ts';
import { AC, CAMERA_KIND, PACK_NEXT, PACK_PREVIOUS, SLOW, docId, framedDoc, previousProblems, type Framing, type JsonObject, type Planted } from './helpers.ts';

const bin = useShow();
const dir = useDir();

const REFUSED: { id: string; word: string; params: JsonObject }[] = [
  { id: 'ortho', word: 'projection', params: { projection: 'PROJECTION_ORTHOGONAL' } },
  { id: 'offset', word: 'h_offset', params: { h_offset: 0.5 } },
];

function refusals(planted?: Planted): Map<string, string[]> {
  const docs = REFUSED.map((r, i) => {
    const f: Framing = { title: `A Camera3D with ${r.word} ${JSON.stringify(r.params[r.word])}`, size: [1600, 900], params: {}, points: [] };
    return show(docId(i + 1), framedDoc(f, { [r.id]: { kind: CAMERA_KIND, params: r.params } }));
  });
  const sc = scenario(dir(), REFUSED.map((_, i) => docId(i + 1)), docs, [PACK_NEXT]);
  if (planted) sc['planted'] = planted;
  const replies = runShow(bin(), sc);
  return new Map(REFUSED.map((r, i) => [r.word, refusalProblems(replies[i]!, r.id, r.word)]));
}

describe(`${AC[3]} what the camera word can't honor is refused by name, and the previous minor is untouched`, () => {
  it(`${AC[3]} an orthographic projection and a nonzero h_offset are each refused at their input's path and not drawn`, () => {
    none([...refusals().values()].flat(), 'the two refusals');
  }, SLOW);

  it(`${AC[3]} the planted camera_offset_dropped draws a nonzero h_offset and fails, naming h_offset`, () => {
    const p = refusals('camera_offset_dropped');
    failsNaming(p.get('h_offset')!, ['offset', 'h_offset'], 'the planted camera_offset_dropped');
  }, SLOW);

  it(`${AC[3]} with ${PACK_NEXT.version} installed beside it, ${PACK_PREVIOUS.version} expands its existing examples as it did at the base`, () => {
    const p = previousProblems(bin(), dir());
    none([...p.installs, ...p.expansions], `the examples under ${PACK_PREVIOUS.id}@${PACK_PREVIOUS.version}`);
  }, SLOW);

  it(`${AC[3]} the planted range_word_dropped, refused at install or installed, keeps ${PACK_PREVIOUS.version}'s light examples from expanding as at the base and fails, naming them`, () => {
    expect(existsSync(join(PACK_NEXT.dir, 'pack.json')), `${PACK_NEXT.id}@${PACK_NEXT.version} ships beside ${PACK_PREVIOUS.version}`).toBe(true);
    const p = previousProblems(bin(), dir(), 'range_word_dropped');
    failsNaming(p.expansions, ['point_r8', 'spot_r8'], 'the planted range_word_dropped');
  }, SLOW);
});
