import { describe, expect, it } from 'vitest';

import { AC2, distinctColors, DOC, failsNaming, IDS, type JsonObject, lookBytes, movingDoc, namingLook, none, notices, renderBack, runShow, scenario, sameRenderBack, seedEvidence, type ShowPlanted, shown, snapshot, type Snap, sub, TIMEOUT, touchingDoc, useDeepShow, useDir, visibleBoxes } from './helpers.ts';

const deepShow = useDeepShow();
const dir = useDir();
const A = DOC(1);
const B = DOC(2);

function evidenceWithLook(name: string): { evidence: string; stored: Record<string, JsonObject> } {
  const evidence = sub(dir(), `evidence-${name}`);
  return { evidence, stored: storedDocs(seedEvidence(evidence, lookBytes())) };
}
function storedDocs(lookSha: string): Record<string, JsonObject> {
  const look = namingLook(lookSha);
  return { [A]: touchingDoc(look), [B]: movingDoc(look) };
}

function renderBackOfB(before: { doc: string; seconds: number } | null, planted: ShowPlanted | null, name: string): Snap {
  const { evidence, stored } = evidenceWithLook(name);
  const calls = [...(before ? [renderBack(before.doc, before.seconds)] : []), renderBack(B, 2)];
  const replies = runShow(deepShow(), scenario(evidence, stored, calls, planted), name);
  if (before) snapshot(evidence, replies[0]!, `${name}: the render-back before B`);
  return snapshot(evidence, replies[replies.length - 1]!, `${name}: the render-back of B at 2 s`);
}

function afterA(planted: ShowPlanted | null): string[] {
  const alone = renderBackOfB(null, planted, 'alone');
  const after = renderBackOfB({ doc: A, seconds: 0 }, planted, 'after-a');
  return sameRenderBack(alone, after, 'after document A');
}

function afterEarlierT(): string[] {
  const alone = renderBackOfB(null, null, 'alone');
  const after = renderBackOfB({ doc: B, seconds: 0 }, null, 'after-b-at-0');
  return sameRenderBack(alone, after, 'after B at 0 s');
}

describe(`${AC2} a render-back of document B at 2 s in one deep-show process`, () => {
  it(`${AC2} B at 2 s has the same pixel hash whether or not A, with the same item IDs at other places, was rendered back first`, () => {
    none(afterA(null), 'B after A against B alone');
  }, TIMEOUT);

  it(`${AC2} B at 2 s has the same pixel hash whether or not B at 0 s was rendered back first`, () => {
    none(afterEarlierT(), 'B after B at 0 s against B alone');
  }, TIMEOUT);

  it(`${AC2} the planted render_back_keeps_first_ranks fails after A, naming the thin box`, () => {
    failsNaming(afterA('render_back_keeps_first_ranks'), [/c_slab [1-9]\d* px/], 'render_back_keeps_first_ranks after A');
  }, TIMEOUT);

  it(`${AC2} A and B at 2 s render back in the look they name, each drawing its boxes with no issue and no blank notice, and differ`, () => {
    const { evidence, stored } = evidenceWithLook('both');
    const replies = runShow(deepShow(), scenario(evidence, stored, [renderBack(A, 2), renderBack(B, 2)]), 'A and B');
    const snaps = [snapshot(evidence, replies[0]!, 'A at 2 s'), snapshot(evidence, replies[1]!, 'B at 2 s')];
    snaps.forEach((s, i) => {
      const what = i === 0 ? 'A at 2 s' : 'B at 2 s';
      expect(notices(s.reply), `${what} carries no snapshot_blank notice: ${shown(s.reply['notices'])}`).not.toContain('snapshot_blank');
      expect(distinctColors(s.image), `${what} draws more than a flat ground`).toBeGreaterThan(2);
      const boxes = visibleBoxes(s.reply);
      for (const id of [IDS.mover, IDS.base]) expect(boxes.has(id), `${what}: the visible table lists ${id}: ${shown(s.reply['visible'])}`).toBe(true);
    });
    expect(snaps[0]!.hash, 'A and B at 2 s draw different pictures').not.toBe(snaps[1]!.hash);
  }, TIMEOUT);
});
