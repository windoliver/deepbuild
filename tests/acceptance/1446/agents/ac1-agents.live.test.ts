import { describe, it } from 'vitest';
import { AC1, TIMEOUT, TOOL, judgeDrawing, none, openDrawingWorld, prove, session } from './helpers.ts';

describe(`${AC1} a drawing job from a real agent session, run through deep_job on a model served on a loopback fixture`, () => {
  for (const agent of ['claude-code', 'codex'] as const) {
    it(`${AC1} a real ${agent} session's drawing job on ${TOOL} ends done with frame.0 kept by hash, its bytes the fixture's answer, its made_by filled, and the fixture's answers counting no plan usage`, async () => {
      const d = await openDrawingWorld();
      const s = await session(d, agent);
      prove(d, s);
      none(await judgeDrawing(d, s), `the ${agent} session's drawing job`);
    }, TIMEOUT);
  }
});
