import { describe, expect, it } from 'vitest';
import {
  AC1, CAPTURES, CHECK, KIND, PLANTED, TIMEOUT, TOLERANCE, VIEWS, brief, captureOf, coverage, doneOf, impostor, installPlanted, openHub, outputsOf, proof, receiptOf, reuseCaptures, show, statusOf, stored, viewsNamed, wrongViews,
} from './helpers.ts';

const CAPTURED = Array.from({ length: VIEWS }, (_, v) => v).filter((v) => captureOf(v, VIEWS, CAPTURES) === v);
const REUSED = Array.from({ length: VIEWS }, (_, v) => v).filter((v) => !CAPTURED.includes(v));

describe(`${AC1} an impostor of the 2,000-triangle tree at views 16, size 2,048 matches its coverage at below_px 512`, () => {
  it(`${AC1} the impostor run is done, every tile's alpha matches the tree's silhouette, its outputs are stored by hash and a rerun is a cache hit`, async () => {
    const hub = await openHub();
    expect(typeof hub === 'string' ? hub : '', `a hub with packages/jobs/asset-tools installed and its ${KIND} tool listed`).toBe('');
    if (typeof hub === 'string') return;
    expect(hub.mesh.triangles, 'the tree fixture holds exactly 2,000 triangles').toBe(2000);
    const run = await impostor(hub);
    const d = doneOf(hub, run, `the ${KIND} run on the tree`);
    expect(typeof d === 'string' ? d : '', `deep_job ${KIND} is done with an atlas in the evidence store, past ${CHECK}`).toBe('');
    if (typeof d === 'string') return;
    for (const [name, sha] of Object.entries(d.outputs)) expect(stored(hub, sha) !== null, `output ${name} is named by its SHA-256 and held under it in the evidence store: ${show(d.run.outcome.value.outputs, 400)}`).toBe(true);
    const judged = coverage(hub.mesh, d.atlas);
    expect(typeof judged === 'string' ? judged : '', 'the atlas is 2,048 × 2,048').toBe('');
    if (typeof judged === 'string') return;
    expect(wrongViews(judged), `views whose tile alpha misses the tree's silhouette by more than ${TOLERANCE * 100}% of its pixels: ${show(judged.map((j) => [j.view, j.mismatched, j.silhouette]), 1200)}`).toEqual([]);
    expect(receiptOf(d.run.outcome).cache, `the first run computes: ${brief(d.run)}`).toBe('miss');
    const again = await impostor(hub);
    expect(typeof again === 'string' ? again : '', 'the rerun gives a reply').toBe('');
    if (typeof again === 'string') return;
    proof('ac1-right.json', { mesh: hub.glbSha, first: d.run.outcome.value, rerun: again.outcome.value, rerun_started: again.started, judged });
    expect({ status: statusOf(again.outcome), cache: receiptOf(again.outcome).cache, outputs: outputsOf(again.outcome), started: again.started }, `the identical rerun: ${brief(again)}`)
      .toEqual({ status: 'done', cache: 'hit', outputs: d.outputs, started: 0 });
  }, TIMEOUT);

  it(`${AC1} the planted ${PLANTED} impostor that reuses its 4 captures for all 16 tiles fails ${CHECK}, naming a view it got wrong`, async () => {
    const hub = await openHub();
    expect(typeof hub === 'string' ? hub : '', `a hub with packages/jobs/asset-tools installed and its ${KIND} tool listed`).toBe('');
    if (typeof hub === 'string') return;
    const right = doneOf(hub, await impostor(hub), `the right ${KIND} run`);
    expect(typeof right === 'string' ? right : '', `the right tool's atlas, which the plant rewrites`).toBe('');
    if (typeof right === 'string') return;
    const judged = coverage(hub.mesh, reuseCaptures(right.atlas, VIEWS, CAPTURES));
    expect(typeof judged === 'string' ? judged : '', 'the planted atlas is 2,048 × 2,048').toBe('');
    if (typeof judged === 'string') return;
    expect(wrongViews(judged), `this suite's judge on the planted atlas finds every reused tile wrong and every captured tile right: ${show(judged.map((j) => [j.view, j.share.toFixed(3)]), 1200)}`).toEqual(REUSED);
    const planted = await installPlanted(hub);
    expect(typeof planted === 'string' ? planted : '', `the planted ${PLANTED} installed and listed for ${KIND}`).toBe('');
    if (typeof planted === 'string') return;
    const run = await impostor(hub, planted.tool);
    expect(typeof run === 'string' ? run : '', `the ${KIND} run on ${PLANTED} gives a reply`).toBe('');
    if (typeof run === 'string') return;
    const reason = String(run.outcome.value.reason ?? '');
    const named = viewsNamed(reason).filter((v) => v < VIEWS);
    proof('ac1-planted.json', { reply: run.outcome.value, named, judged });
    expect({ status: statusOf(run.outcome), check: run.outcome.value.check }, `the planted run: ${brief(run)}`).toEqual({ status: 'failed', check: CHECK });
    expect(named.filter((v) => REUSED.includes(v)), `the reason names a view the planted atlas got wrong (${REUSED.join(', ')}), as "view <n>" or its angle "<deg>°": ${reason}`).not.toEqual([]);
  }, TIMEOUT);
});
