import { join } from 'node:path';
import { describe, it } from 'vitest';
import { type JsonObject, blocked, isObject, none, requireGpu, shown, useBins, useOut } from '../464/helpers.ts';
import { AC, SIZE, docId, finishedLook, keptJson, keptText, newDir, pastelLut, presented, refusedLuts, runHub, sentScene, webExport, wrotePage } from '../5685/helpers.ts';

const bins = useBins(['deep-show']);
const out = useOut();

const isCurrent = (revisions: JsonObject): boolean => {
  const newest = Array.isArray(revisions['revisions']) ? revisions['revisions'].at(-1) : undefined;
  return isObject(newest) && newest['state'] === 'current';
};

describe(`${AC[3]} a pinned asset that can't be admitted stops the web export`, () => {
  it(`${AC[3]} the web export of a presented scene whose LUT is missing from the store, or has a NaN in it, is refused with the intake's code and writes no page`, () => {
    requireGpu();
    const root = out();
    const evidence = newDir(root, 'evidence');
    const held = { what: 'a LUT the store holds', lut: keptText(evidence, pastelLut()), code: '' };
    const cases = [held, ...refusedLuts(evidence)].map((c, k) => ({ ...c, id: docId(k + 1), bundle: join(root, `bundle-${k}`) }));
    const callsOf = ({ id, lut, bundle }: (typeof cases)[number]): JsonObject[] => [
      presented(id, sentScene(keptJson(evidence, finishedLook(lut))), SIZE), { call: 'revisions', doc: id }, webExport(id, bundle),
    ];
    const replies = runHub(bins.bin('deep-show'), evidence, Object.fromEntries(cases.map(({ id }) => [id, null])), cases.flatMap(callsOf));
    const exports = cases.map((c, k) => {
      const [frame, revisions, exported] = replies.slice(k * 3, k * 3 + 3) as [JsonObject, JsonObject, JsonObject];
      if (!isCurrent(revisions)) blocked(`${c.what}: the scene has no current revision to export: ${shown(revisions)}, after deep_show's ${shown(frame)}`);
      return { ...c, exported };
    });
    const [control, ...refused] = exports as [(typeof exports)[number], ...typeof exports];
    if (control.exported['outcome'] !== 'exported' || !wrotePage(control.bundle)) blocked(`${control.what}: the same scene isn't exported for the web: ${shown(control.exported)}`);
    none(refused.flatMap(({ what, code, bundle, exported }) => [
      ...(exported['code'] === code ? [] : [`${what}: the export answers ${shown(exported).slice(0, 300)}, not the code ${code}`]),
      ...(wrotePage(bundle) ? [`${what}: the export writes a page`] : []),
    ]), `${AC[3]} the web export`);
  });
});
