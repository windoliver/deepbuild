import { test } from 'vitest';
import { mustFail } from '../1332/helpers.ts';
import { CRITERION, MIN, must, PLANTS, refusalsOf, SteppedRun, UNCOVERED, waitUntil, withClaudeSettingsReadOnly } from './helpers.ts';

const TURNS = { 100: { launches: ['replaced' as const] }, 101: { launches: ['gated' as const] } };
const ERROR = 'EACCES: permission denied';

async function judgeOtherAgent(plant?: string): Promise<void> {
  const run = await SteppedRun.open({ issues: 2, scope: 'work through #100 and #101 with Claude Code and Codex, one at a time', versions: { codex: UNCOVERED }, plan: TURNS, ...(plant ? { plant } : {}) });
  await run.approve();
  const start = await run.doneBeforeTry('codex', 3, () => run.startOf(101));
  must(start !== undefined, `#101 never started: its turn is claude-code's, and only codex, whose turn #100 is, was refused, ${run.versionCalls('codex').length} times`);
  must(start.data.agent === 'claude-code', `#101 starts in the agent whose turn it is, claude-code, not ${start.data.agent}`);
  const refusal = refusalsOf(await run.w.events()).find((e) => e.data.agent === 'codex');
  must(refusal !== undefined && refusal.log_pos < start.log_pos, `#101 starts after codex was refused for #100: ${JSON.stringify(refusal?.data)}`);
}

async function judgeThrow(plant?: string): Promise<void> {
  const run = await SteppedRun.open({ issues: 2, scope: 'work through #100 and #101 with Codex and Claude Code, one at a time', plan: TURNS, ...(plant ? { plant } : {}) });
  await withClaudeSettingsReadOnly(run.w, async () => {
    await run.approve();
    const start = await run.doneBeforeTry('claude-code', 3, () => run.startOf(101));
    must(start !== undefined, `#101 never started: #100's start threw ${run.versionCalls('claude-code').length} times and took the pass with it; the hub's stderr: ${run.w.hub.stderr().slice(-400)}`);
    const rows = await waitUntil(async () => {
      const shown = await run.rowTexts();
      return shown.get(100)?.includes(ERROR) && shown.get(101)?.includes('"word":"working"') ? shown : undefined;
    }, 2 * MIN);
    must(rows !== undefined, `#100's row carries "${ERROR}" and #101's reads working: ${JSON.stringify([...(await run.rowTexts())])}`);
    const recorded = (await run.w.events()).find((e) => e.kind === 'work.state' && e.data.issue === 100 && JSON.stringify(e.data).includes(ERROR));
    must(recorded !== undefined && start.log_pos < recorded.log_pos, `#101 starts in the pass #100's start threw in, before that pass records its rows: #101 started at ${start.log_pos}, #100's row was recorded at ${recorded?.log_pos}`);
  });
}

test(CRITERION[3], async () => {
  await judgeOtherAgent();
  await mustFail(`the planted run ${PLANTS.holdsRun}`, () => judgeOtherAgent(PLANTS.holdsRun), ['#101 never started']);
}, 120 * MIN);

test(CRITERION[4], async () => {
  await judgeThrow();
  await mustFail(`the planted pass ${PLANTS.throwEndsPass}`, () => judgeThrow(PLANTS.throwEndsPass), ['#101 never started']);
}, 120 * MIN);
