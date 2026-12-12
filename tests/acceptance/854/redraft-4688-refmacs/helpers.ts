import { IDLE_AT_REST, LOAD_AT_REST, type JsonObject, type NotShownState } from '../redraft-refmacs/helpers.ts';

export * from '../redraft-refmacs/helpers.ts';

export function runWithWindowNotShown(state: NotShownState): JsonObject {
  const waited = { opened_frames: 0, seconds: 10.02, frames: 0, drawn: [], wakeups: 0, cpu_ms: 4, cpu_fraction: 4 / 10_020, request_frames: 0, loadStart: LOAD_AT_REST, loadEnd: LOAD_AT_REST, idle: IDLE_AT_REST };
  return state === 'headless' ? waited : { ...waited, window: { state, shown_ms: 0 } };
}
