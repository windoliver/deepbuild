import { describe, it } from 'vitest';
import { KEPT, MAPPING, drawing, finalFields, keptItem } from './fixtures.ts';
import { AC, arr, failsNaming, none, obj, requireMetal, runWithRays, shown, useBin, useDir, type JsonObject } from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const IOU = 0.99;
function mismatched(planted?: 'final_traces_flat_view'): string[] {
  requireMetal();
  const out = dir();
  const [reply] = runWithRays(gpu(), out, [drawing(out, keptItem({ mapping: MAPPING }), finalFields(256, { iou: IOU, exposure: 0.33 }))], planted);
  const failed = reply!['code'] === 'failed';
  const rows: JsonObject[] = failed
    ? arr(reply!['issues'], 'the failed final\'s issues').map((i, k) => obj(i, `issues[${k}]`)).filter((i) => i['check'] === 'final.match')
    : arr(obj(obj(reply!['receipt'], `the final's receipt: ${shown(reply)}`)['final'], 'receipt.final')['match'], 'receipt.final.match').map((m, k) => obj(m, `match[${k}]`));
  const kept = rows.filter((m) => m['item'] === KEPT);
  if (kept.length === 0) return [`final.match reads no ${KEPT}: ${shown(reply)}`];
  return kept.filter((m) => failed || !(Number(m['iou']) >= IOU)).map((m) => `final.match holds ${KEPT} at an IoU of ${Number(m['iou']).toFixed(3)}, under ${IOU}`);
}

describe(`${AC[6]} final.match on a kept item 40° off the axis`, () => {
  it(`${AC[6]} the final traced through the stereographic lens holds the item at an IoU of at least 0.99 against its real-time frame`, () => {
    none(mismatched(), 'the final through the mapped lens');
  });

  it(`${AC[6]} a planted final that traces the flat view fails final.match, naming the item and its IoU`, () => {
    failsNaming(mismatched('final_traces_flat_view'), `${KEPT} at an IoU of 0.`, 'a final that traces the flat view');
  });
});
