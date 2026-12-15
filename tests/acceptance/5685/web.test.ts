import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type Image, failsNaming, none, requireGpu, shown, useBins, useOut } from '../464/helpers.ts';
import {
  AC, SIZE, type Stage, docId, everyStageShows, finishedLook, keptJson, keptText, newDir, pastelLut, presented, refusedLuts, runHub, sentScene, stillOf, storedScene, unlikeTheStill, webExport, wrotePage,
} from './helpers.ts';
import { pageFrame } from './web.ts';

const bins = useBins(['deep-show']);
const out = useOut();
const STAGES: Stage[] = ['color_transform', 'exposure', 'tone_map', 'grade'];

async function pageUnlikeTheStill(root: string, planted?: string): Promise<string[]> {
  const evidence = newDir(root, 'evidence');
  const bundle = join(root, 'bundle');
  const lut = keptText(evidence, pastelLut());
  const shows = [undefined, ...STAGES].map((dropped, k) => ({ id: docId(k + 1), document: sentScene(keptJson(evidence, finishedLook(lut, dropped))) }));
  const docs = Object.fromEntries(shows.map(({ id }) => [id, null]));
  const replies = runHub(bins.bin('deep-show'), evidence, docs, [...shows.map(({ id, document }) => presented(id, document, SIZE)), webExport(docId(1), bundle)], planted);
  const [still, ...dropped] = shows.map((_, k) => stillOf(evidence, replies[k]!, k === 0 ? 'the scene in its finished look' : `the scene with no ${STAGES[k - 1]}`));
  everyStageShows(still!, Object.fromEntries(STAGES.map((stage, k) => [stage, dropped[k]!])) as Record<Stage, Image>);
  const exported = replies[shows.length]!;
  expect(exported['outcome'], `the scene is exported for the web: ${shown(exported)}`).toBe('exported');
  return unlikeTheStill(await pageFrame(bundle), still!, "the page's frame");
}

describe(`${AC[1]} the web player draws a finished look as the app's own still does`, () => {
  it(`${AC[1]} a scene whose look has an exposure, a tone map, a grade and a pinned 33³ LUT draws in a browser on WebGPU as the app's still of it, at least 99% of pixels within 2 code values a channel`, async () => {
    requireGpu();
    none(await pageUnlikeTheStill(out()), `${AC[1]} the page against the still`);
  });
});

describe(`${AC[3]} a pinned asset that can't be admitted stops the web export`, () => {
  it(`${AC[3]} the web export of a scene whose LUT is missing from the store, or has a NaN in it, is refused with the intake's code and writes no page`, () => {
    requireGpu();
    const root = out();
    const evidence = newDir(root, 'evidence');
    const cases = refusedLuts(evidence).map((c, k) => ({ ...c, id: docId(k + 1), bundle: join(root, `bundle-${k}`) }));
    const docs = Object.fromEntries(cases.map(({ id, lut }) => [id, storedScene(keptJson(evidence, finishedLook(lut)), id)]));
    const replies = runHub(bins.bin('deep-show'), evidence, docs, cases.map(({ id, bundle }) => webExport(id, bundle)));
    none(cases.flatMap(({ what, code, bundle }, k) => [
      ...(replies[k]!['code'] === code ? [] : [`${what}: the export answers ${shown(replies[k]).slice(0, 300)}, not the code ${code}`]),
      ...(wrotePage(bundle) ? [`${what}: the export writes a page`] : []),
    ]), `${AC[3]} the web export`);
  });
});

describe(`${AC[4]} a page that drops the transform fails criterion 1`, () => {
  it(`${AC[4]} the page the planted web_transform_dropped exports fails criterion 1 on its pixels`, async () => {
    requireGpu();
    failsNaming(await pageUnlikeTheStill(out(), 'web_transform_dropped'), ["the page's frame", "code values from the app's still"], 'web_transform_dropped');
  });
});
