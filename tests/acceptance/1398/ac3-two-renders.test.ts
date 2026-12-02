import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ENCODE_FALLBACK, ID, PNG_SEQ, SUITE, TIMEOUT, carriedFailures, docId, exportCall, exportedOf, failsNaming, filmDoc, jobTool, none, ownPipelineFailures, pinned,
  present, presentedOf, proof, requireGpu, rowText, rowsOf, runShow, scenarioOf, sceneDoc, show, shownOf, useBins, useFolders,
  type Exported, type JsonValue, type ShowPlanted, type Shown,
} from './helpers.ts';

const bin = useBins(['deep-show']);
const folder = useFolders();
const [FILM, SCENE] = [docId(1), docId(2)];
const FRAMES = 12;

function twoRenders(planted?: ShowPlanted): { first: Exported; second: Shown } {
  const dir = folder();
  const what = planted ? `planted ${planted}` : 'one process';
  const [held, film, scene] = runShow(bin('deep-show'), scenarioOf(join(dir, 'evidence'), [FILM, SCENE], [
    present(FILM, filmDoc(FRAMES, { shadow: true })),
    exportCall(FILM, join(dir, 'film'), { ...PNG_SEQ, ...pinned(SUITE.surface.id) }),
    show(SCENE, sceneDoc({ shadow: false })),
  ], { job_tools: [jobTool(SUITE.surface, dir)], ...(planted ? { planted } : {}) }));
  presentedOf(held!, `${what}: the film`);
  const first = exportedOf(film!, `${what}: the first render, the film's export through ${SUITE.surface.id}`);
  expect(first.encoder, `${what}: the first render was encoded by the tool its brief pins`).toBe(SUITE.surface.id);
  expect(first.handoff, `${what}: the tool, which declares surface input, was handed its frames by copy`).toBe('copy');
  none(first.list.failures, `${what}: the first render's list`);
  const fallback = rowsOf(first.list.rows, ENCODE_FALLBACK);
  expect(fallback.length, `${what}: the first render lists its fallback, ${ENCODE_FALLBACK} (a tool that declares surface input, handed copies): ${JSON.stringify(first.receipt['degradations'])}`).toBeGreaterThan(0);
  const second = shownOf(scene!, `${what}: the second render, the render-back of the crate with no shadow`);
  proof(`${what}: two renders`, {
    first: { degradations: first.receipt['degradations'] as JsonValue, pipelines: first.receipt['pipelines'] as JsonValue },
    second: { degradations: second.reply['degradations'] ?? null, pipelines: second.reply['pipelines'] ?? null },
  });
  return { first, second };
}

function alone(): Shown {
  const dir = folder();
  const [scene] = runShow(bin('deep-show'), scenarioOf(join(dir, 'evidence'), [SCENE], [show(SCENE, sceneDoc({ shadow: false }))]));
  return shownOf(scene!, 'the same render-back alone in a fresh process');
}

function judged(r: { first: Exported; second: Shown }, own: Shown): string[] {
  const failures = carriedFailures(r.first.list.rows, r.second.list, 'the second render');
  const mine = new Set(own.list.rows.map(rowText));
  for (const row of r.second.list.rows) if (!mine.has(rowText(row))) failures.push(`the second render lists ${rowText(row)}, which the same render alone in a fresh process doesn't`);
  return [...failures, ...own.list.failures, ...ownPipelineFailures(r.second.pipelines, own.pipelines, r.first.pipelines, 'the second render')];
}

describe(`${ID[3]} two renders in one process, the first with a fallback`, () => {
  it(`${ID[3]} the second lists none of the first's rows and only its own pipelines, as the same render lists them alone in a fresh process`, () => {
    requireGpu('a 3D render-back');
    none(judged(twoRenders(), alone()), ID[3]);
  }, TIMEOUT);

  it(`${ID[3]} a planted process-wide list carries the first render's row into the second and fails, naming the row`, () => {
    requireGpu('a 3D render-back');
    const planted = twoRenders('fallback_list_process_wide');
    const failures = judged(planted, alone());
    failsNaming(failures, [ENCODE_FALLBACK, 'a row of the render before it'], 'the planted process-wide list');
  }, TIMEOUT);
});
