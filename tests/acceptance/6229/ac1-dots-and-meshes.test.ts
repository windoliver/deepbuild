import { join } from 'node:path';
import { describe, it } from 'vitest';
import {
  AC, DOTS, FIXTURE_LOOK, SHARDS, TIMEOUT, embersDoc, exportPage, exportedPage, failsNaming, filmFrames, none, onGrid, outside, placeFailures, putEvidence,
  shows, union, useBin, useFolders, type Planted,
} from './helpers.ts';
import { readPage } from './web.ts';

const SEEKS = [1.5, 3, 0.8];
const PLAY = { from: 1, frames: 60, capture: [20, 40, 60] };
const NAMED = { [DOTS]: `${DOTS} (draw: dot)`, [SHARDS]: `${SHARDS} (draw: mesh)` };

const show = useBin('deep-show');
const folders = useFolders();

async function embersFailures(planted?: Planted): Promise<string[]> {
  const ev = folders();
  const bundle = join(folders(), 'bundle');
  putEvidence(ev, [FIXTURE_LOOK]);
  const what = planted ? `the embers exported under ${planted}` : 'the embers exported';
  exportedPage(exportPage(show(), ev, embersDoc(), bundle, what, planted), bundle, what);
  const page = await readPage(bundle, SEEKS, PLAY);
  const failures = [...page.failures];
  const reads = [...page.seeks, ...page.plays].map((r) => ({ ...r, at: onGrid(r.t, r.how, failures) }));
  const films = filmFrames(show(), ev, { all: embersDoc(), no_dots: embersDoc(DOTS), no_shards: embersDoc(SHARDS) }, reads.map((r) => r.at), page.size, folders(), "the embers' film");
  for (const r of reads) {
    const film = films.all.get(r.at)!;
    const dots = shows(film, films.no_dots.get(r.at)!, NAMED[DOTS], r.how);
    const shards = shows(film, films.no_shards.get(r.at)!, NAMED[SHARDS], r.how);
    failures.push(
      ...placeFailures(NAMED[DOTS], r.how, r.image, film, dots),
      ...placeFailures(NAMED[SHARDS], r.how, r.image, film, shards),
      ...placeFailures('the frame away from both items', r.how, r.image, film, outside(union(dots, shards))),
    );
  }
  return failures;
}

describe(`${AC[1]} in headless Chrome with WebGPU, a 3D scene's particles drawn as dots and as meshes show in the exported page where the film shows them`, () => {
  it(`${AC[1]} after seeks to 1.5 s, 3.0 s and back to 0.8 s, and at three frames while the page plays from 1.0 s, the dots and the tumbling shards on the page's canvas are the film's frame at that time within 2 code values on 99% of the pixels each item covers there, and so is the rest of the frame`, async () => {
    none(await embersFailures(), 'the embers on the page against the film');
  }, TIMEOUT);

  it(`${AC[1]} a planted player that drops the particles (web_drops_particles) fails that comparison, naming both items`, async () => {
    failsNaming(await embersFailures('web_drops_particles'), [NAMED[DOTS], NAMED[SHARDS]], 'the page whose player drops the particles');
  }, TIMEOUT);
});
