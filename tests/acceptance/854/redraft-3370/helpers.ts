import { LOAD_AT_REST, judged, obj, str, type JsonObject } from '../redraft-3300/helpers.ts';

export * from '../redraft-3300/helpers.ts';

export type NotShownState = 'headless' | 'hidden' | 'covered';

export function judgedWindowNotShown(report: JsonObject): string | null {
  const verdict = judged(report);
  const window = obj(verdict['window'], `the lane's judge reads the window each run held: ${JSON.stringify(verdict).slice(0, 1500)}`);
  if (str(window['status'], 'verdict.window.status') === 'PASS') return null;
  return `INCONCLUSIVE: the lane's judge read a window not shown throughout: ${str(window['reason'], 'verdict.window.reason')}`;
}

export function runWithWindowNotShown(state: NotShownState): JsonObject {
  const waited = { opened_frames: 0, seconds: 10.02, frames: 0, drawn: [], wakeups: 0, cpu_ms: 4, cpu_fraction: 4 / 10_020, request_frames: 0, loadStart: LOAD_AT_REST, loadEnd: LOAD_AT_REST };
  return state === 'headless' ? waited : { ...waited, window: { state, shown_ms: 0 } };
}
