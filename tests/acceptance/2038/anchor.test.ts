import { describe, expect, it } from 'vitest';
import { failsNaming, none, useDir, useShow } from '../433/helpers.ts';
import { PACK_AT, SLOW, boardDoc, boundsPath, boxProblems, showAll, type Box, type Planted, type Run, type V2 } from './helpers.ts';

const bin = useShow();
const dir = useDir();

const AT: V2 = [40, 30];
const PARENTS: V2[] = [[1280, 720], [1920, 1080]];

const runOf = (size: V2): Run => ({
  title: `the panel under a ${size[0]} × ${size[1]} u parent frame`,
  doc: boardDoc(`A full-rect Panel in a ${size[0]} × ${size[1]} u frame`, [size[0] + 2 * AT[0], size[1] + 2 * AT[1]], {
    parent: { kind: 'frame@1', params: { box: [AT[0], AT[1], size[0], size[1]] } },
    panel: { kind: 'Panel', parent: 'parent', params: { anchors_preset: 'PRESET_FULL_RECT' } },
  }, [PACK_AT]),
  paths: [boundsPath('panel.frame')],
});

function panelProblems(planted?: Planted): string[][] {
  const seen = showAll(bin(), dir(), PARENTS.map(runOf), planted);
  return PARENTS.map((size, i) => {
    const want: Box = [AT[0], AT[1], AT[0] + size[0], AT[1] + size[1]];
    return boxProblems(seen[i]!, `Panel \`panel\` (PRESET_FULL_RECT) under the ${size[0]} × ${size[1]} u parent`, 'panel.frame', want, 1);
  });
}

describe('#2038.43ccb841 a panel word with the full-frame anchor preset takes its parent frame\'s box', () => {
  it('#2038.43ccb841 under a 1280 × 720 u parent frame and again under a 1920 × 1080 u one, the panel has the parent\'s box both times, within 1 u', () => {
    none(panelProblems().flat(), 'the full-rect panel');
  }, SLOW);

  it('#2038.43ccb841 the planted scene2d_full_rect_fixed passes the first parent and fails the second, naming the panel', () => {
    const [first, second] = panelProblems('scene2d_full_rect_fixed');
    expect(first, 'the twin passes under the 1280 × 720 u parent').toEqual([]);
    failsNaming(second!, ['panel', '1920 × 1080'], 'the planted scene2d_full_rect_fixed');
  }, SLOW);
});
