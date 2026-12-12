import type { CheckResult } from '@deepbuild/conformance';
import type { Ask } from './model.ts';
import { ended, failure, runPlaytest, said } from './run.ts';
import type { Live, Play, PlaytestInput, StandInCall } from './types.ts';

const lived = (play: Play, live: Live): Play => (piece, run) => play(piece, { ...run, live });

export function runFallback(input: PlaytestInput, play: Play, ask: Ask): Promise<CheckResult> {
  return runPlaytest(input, lived(play, { refuse: true }), ask);
}

const called = (c: StandInCall): string => `step ${c.step}: request ${c.request} of ${c.template} "${c.prompt}" ${c.state}${c.sha256 ? ` ${c.sha256}` : ''}`;

export async function runRecorded(input: PlaytestInput, play: Play, ask: Ask): Promise<CheckResult> {
  const live = input.live;
  const answering = lived(play, { answers: live?.answers ?? [], ...(live?.endpoint !== undefined ? { endpoint: live.endpoint } : {}) });
  try {
    await answering(input.piece, { seed: input.seed, span: { steps: 0 }, values: [], frames: [] });
  } catch (e) {
    const why = said(e);
    if (why.startsWith('missing')) return { ...ended([failure('live', `BLOCKED: ${why}`, false)]), outcome: 'missing' };
    return ended([failure('live', `refused before any run: ${why}`, false)]);
  }
  const calls: StandInCall[] = [];
  const result = await runPlaytest(input, async (piece, run) => {
    const answer = await answering(piece, run);
    calls.push(...(answer.live ?? []));
    return answer;
  }, ask);
  return { ...result, readings: { ...result.readings, stand_in_calls: calls.length }, readout: [...(result.readout ?? []), ...calls.map(called)] };
}
