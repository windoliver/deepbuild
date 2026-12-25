import { describe, expect, it } from 'vitest';
import { failsNaming, none, useDir, useShow } from '../433/helpers.ts';
import { PACK_AT, SLOW, boardDoc, boundsPath, boxOf, showAll, type JsonObject, type Planted } from './helpers.ts';

const bin = useShow();
const dir = useDir();

const HEIGHT = 300;
const GAP = 8;
const CHILDREN = ['first', 'middle', 'last'] as const;

const ITEMS: Record<string, JsonObject> = {
  column: { kind: 'VBoxContainer', params: { position: [20, 20], size: [200, HEIGHT], separation: GAP } },
  first: { kind: 'Button', parent: 'column', params: { text: 'First' } },
  middle: { kind: 'Button', parent: 'column', params: { text: 'Middle', size_flags_vertical: 'SIZE_EXPAND_FILL' } },
  last: { kind: 'Button', parent: 'column', params: { text: 'Last' } },
};

function columnProblems(planted?: Planted): string[] {
  const doc = boardDoc('Three buttons in a column, the middle one expanding', [400, 400], ITEMS, [PACK_AT]);
  const ids = ['column', ...CHILDREN].map((id) => `${id}.frame`);
  const s = showAll(bin(), dir(), [{ title: 'the column document', doc, paths: ids.map(boundsPath) }], planted)[0]!;
  const read = ids.map((id) => boxOf(s, id));
  const missing = read.flatMap((r) => (r.problem ? [r.problem] : []));
  if (missing.length) return missing;
  const heights = read.map((r) => r.box![3] - r.box![1]);
  const [column, first, middle, last] = heights as [number, number, number, number];
  const h = first;
  const want = HEIGHT - 2 * h - 2 * GAP;
  const out: string[] = [];
  if (Math.abs(column - HEIGHT) > 1) out.push(`VBoxContainer \`column\`: column.frame is ${column} u tall, not ${HEIGHT} u within 1 u`);
  if (!(h > 0 && want > 0)) out.push(`Button \`first\`: its hug height is ${h} u, which leaves ${want} u for the middle child`);
  if (Math.abs(last - h) > 1) out.push(`Button \`last\`: last.frame is ${last} u tall, not the hug height ${h} u of \`first\` within 1 u`);
  if (Math.abs(middle - want) > 1) out.push(`Button \`middle\` (SIZE_EXPAND_FILL), the middle child: middle.frame is ${middle} u tall, not 300 - 2h - 16 = ${want} u (h = ${h} u) within 1 u`);
  return out;
}

describe('#2038.f45c7be2 a column word holding three button words, the middle one expanding', () => {
  it('#2038.f45c7be2 the first and third keep their hug height h and the middle one is 300 - 2h - 16 u tall, within 1 u', () => {
    none(columnProblems(), 'the column');
  }, SLOW);

  it('#2038.f45c7be2 the planted scene2d_expand_dropped leaves the middle at h and fails, naming the middle child', () => {
    const problems = columnProblems('scene2d_expand_dropped');
    failsNaming(problems, ['middle'], 'the planted scene2d_expand_dropped');
    expect(problems.filter((p) => !p.startsWith('Button `middle`')), 'the twin fails only on the middle child').toEqual([]);
  }, SLOW);
});
