import { describe, expect, it } from 'vitest';

import { ac, DOC, failsNaming, movingDoc, none, renderBack, runShow, scenario, sameRenderBack, type ShowPlanted, snapshot, sub, TIMEOUT, touchingDoc, useBins, useDir } from './helpers.ts';

const bins = useBins(['deep-show']);
const dir = useDir();
const A = DOC(1);
const B = DOC(2);

function renderBackOfB(before: { doc: string; seconds: number } | null, planted: ShowPlanted | null, name: string): ReturnType<typeof snapshot> {
  const evidence = sub(dir(), `evidence-${name}`);
  const calls = [...(before ? [renderBack(before.doc, before.seconds)] : []), renderBack(B, 2)];
  const replies = runShow(bins.bin('deep-show'), scenario(evidence, { [A]: touchingDoc(), [B]: movingDoc() }, calls, planted), name);
  if (before) snapshot(evidence, replies[0]!, `${name}: the render-back before B`);
  return snapshot(evidence, replies[replies.length - 1]!, `${name}: the render-back of B at 2 s`);
}

function afterA(planted: ShowPlanted | null): string[] {
  const alone = renderBackOfB(null, planted, 'alone');
  const after = renderBackOfB({ doc: A, seconds: 0 }, planted, 'after-a');
  return sameRenderBack(alone, after, 'after document A');
}

function afterEarlierT(planted: ShowPlanted | null): string[] {
  const alone = renderBackOfB(null, planted, 'alone');
  const after = renderBackOfB({ doc: B, seconds: 0 }, planted, 'after-b-at-0');
  return sameRenderBack(alone, after, 'after B at 0 s');
}

describe(`${ac(2)} a render-back of document B at 2 s in one deep-show process`, () => {
  it(`${ac(2)} B at 2 s has the same pixel hash whether or not A, with the same item IDs at other places, was rendered back first`, () => {
    none(afterA(null), 'B after A against B alone');
  }, TIMEOUT);

  it(`${ac(2)} B at 2 s has the same pixel hash whether or not B at 0 s was rendered back first`, () => {
    none(afterEarlierT(null), 'B after B at 0 s against B alone');
  }, TIMEOUT);

  it(`${ac(2)} the planted render_back_keeps_first_ranks fails after A, naming the thin box`, () => {
    failsNaming(afterA('render_back_keeps_first_ranks'), [/c_slab [1-9]\d* px/], 'render_back_keeps_first_ranks after A');
  }, TIMEOUT);

  it(`${ac(2)} B alone and A differ, so the render-back draws what each document places`, () => {
    const evidence = sub(dir(), 'evidence-both');
    const replies = runShow(bins.bin('deep-show'), scenario(evidence, { [A]: touchingDoc(), [B]: movingDoc() }, [renderBack(A, 2), renderBack(B, 2)]), 'A and B');
    const a = snapshot(evidence, replies[0]!, 'A at 2 s');
    const b = snapshot(evidence, replies[1]!, 'B at 2 s');
    expect(a.hash, 'A and B at 2 s draw different pictures').not.toBe(b.hash);
  }, TIMEOUT);
});
