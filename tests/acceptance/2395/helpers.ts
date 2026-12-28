import { scenario as scenario2386, type JsonObject, type Panel } from '../2386/helpers.ts';

export {
  DOC, REPO, Script, TIMEOUT, failsNaming, inconclusive, judge, lane, loadNow, median, none, num, obj, once, presented, putEvidence, releaseBin, runShow,
  selectionOf, solidAtlas, timingProblem, toPanel, useBin, useTemp, viewOf, type Box, type JsonObject, type JsonValue, type Load, type Panel, type Pt,
  type View,
} from '../2386/helpers.ts';
export { assemble, type Program } from '../535/helpers.ts';

export const AC = {
  1: 'AC1 #2395.1c92ebd1',
  2: 'AC2 #2395.d7621325',
  3: 'AC3 #2395.1e975cb3',
  4: 'AC4 #2395.425fda9c',
} as const;

export type Planted = 'rows_without_draw_place' | 'rows_stacked_by_key';

export function scenario(evidence: string, panels: Panel[], calls: JsonObject[], planted?: Planted): JsonObject {
  return { ...scenario2386(evidence, panels, calls, { clock: true }), ...(planted ? { planted } : {}) };
}
