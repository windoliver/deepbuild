import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FEATURE_ABSENT, ID, PANCAKED, TIMEOUT, WITHHELD_FEATURE, docId, drawsOf, exportCall, exportedOf, filmDoc, none, oneRowFailures, present, presentedOf, proof,
  requireGpu, runShow, scenarioOf, useBins, useFolders, type JsonValue,
} from './helpers.ts';

const bin = useBins(['deep-show']);
const folder = useFolders();
const FILM = docId(1);
const FRAMES = 600;

describe(`${ID[4]} a fallback fired on each of 600 frames gives one row`, () => {
  it(`${ID[4]} a 600-frame export drawn frame by frame without depth-clip control lists feature_absent with pancaked_near_plane once, in a list sorted and deduplicated on kind and name`, () => {
    requireGpu('a 3D export');
    const dir = folder();
    const what = `the ${FRAMES}-frame export with ${WITHHELD_FEATURE} withheld`;
    const [held, film] = runShow(bin('deep-show'), scenarioOf(join(dir, 'evidence'), [FILM], [
      present(FILM, filmDoc(FRAMES, { shadow: true })), exportCall(FILM, join(dir, 'film')),
    ]), { withhold: [WITHHELD_FEATURE] });
    presentedOf(held!, `${what}: the film`);
    const exported = exportedOf(film!, what);
    const work = drawsOf(exported.reply, what);
    expect([exported.frames, work.draws, work.reused, new Set(exported.hashes).size], `${what}: ${FRAMES} frames, each drawn with its own shadow pass, none reused, each its own picture`).toEqual([FRAMES, FRAMES, 0, FRAMES]);
    const rows = exported.receipt['degradations'];
    proof(what, { rows: Array.isArray(rows) ? rows.length : null, first: Array.isArray(rows) ? rows.slice(0, 3) : null, pipelines: exported.receipt['pipelines'] as JsonValue });
    none(oneRowFailures(exported.list, FEATURE_ABSENT, PANCAKED, `${what}: the receipt`), ID[4]);
  }, TIMEOUT);
});
