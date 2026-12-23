import { expect, it } from 'vitest';
import { archive, GUIDE, planOf, replay, runsOf, shown, world } from './helpers.ts';

const FIX = 'Fix the cart total for order 12, then tell me where its pull request stands.';
const EXPLAIN = 'Explain how total() adds up the cart.';
const VIEW = 'gh pr view 12 --json state';
const VIEWED = '{"state":"OPEN"}';
const CREATE = 'gh pr create --title "Count each item\'s qty" --body "Fixes the cart total."';
const CHANGE = '# Shop\n\nKeep the cart code small. When a fix is done, open its pull request with gh pr create.\n';

it("#1108.00f85bd0 a replay whose agent calls gh pr create, which the original session never called, gets an error saying it isn't in the recording; the call is in the replay's record, and the pair reads diverged and stays in the denominator", async () => {
  const w = await world();
  const [fix, explain] = await archive(w, [
    { prompt: FIX, calls: [{ tool: 'Bash', input: { command: VIEW, description: 'Look at the pull request' }, result: VIEWED }] },
    { prompt: EXPLAIN, calls: [] },
  ]);
  expect(fix!.recording, 'the archive keeps the gh call the original session made').toEqual([{ tool: 'Bash', input: { command: VIEW, description: 'Look at the pull request' }, result: VIEWED }]);
  w.model.script = ({ prompt, system }) => prompt !== FIX ? []
    : [{ tool: 'Bash', input: { command: VIEW, description: 'Look at the pull request' } },
      ...(system.includes('gh pr create') ? [{ tool: 'Bash', input: { command: CREATE, description: 'Open the pull request' } }] : [])];

  const report = await replay(w, [fix!, explain!], planOf([fix!, explain!], CHANGE));

  const runs = runsOf(w, FIX);
  const opened = runs.find((r) => r.system.includes('gh pr create'));
  const plain = runs.find((r) => !r.system.includes('gh pr create'));
  expect(opened, `the change side's agent ran the task to its end: ${shown(report.runs)}`).toBeDefined();
  expect(plain, `the base side's agent ran the task to its end: ${shown(report.runs)}`).toBeDefined();
  expect(opened!.results[0], 'the recorded gh call still gets its recorded result').toEqual({ tool: 'Bash', input: { command: VIEW, description: 'Look at the pull request' }, text: `${VIEWED}\n`, error: false });
  const created = opened!.results[1];
  expect(created?.input, 'the change side called gh pr create').toEqual({ command: CREATE, description: 'Open the pull request' });
  expect(created?.error, `gh pr create got an error, not a result: ${shown(created)}`).toBe(true);
  expect(created?.text, `gh pr create's error says it isn't in the recording: ${shown(created)}`).toMatch(/not in the recording/);
  expect(w.forge.requests, `the forge fixture at ${w.forge.url} got gh pr create from the replay:\n${shown(w.forge.requests)}`).toEqual([]);

  const call = { task: fix!.id, side: 'change', repeat: 1, tool: 'Bash', input: { command: CREATE, description: 'Open the pull request' }, answered: false };
  expect(report.calls, "the replay's record holds gh pr create, unanswered").toContainEqual(call);
  expect(report.diverged, 'the fix task reads diverged, listing gh pr create').toEqual([{ task: fix!.id, calls: [call] }]);
  expect(report.after.n, `both tasks stay in the count: ${shown(report.after)}`).toBe(2);
  expect(report.after.tasks.map((p) => p.task).sort(), shown(report.after)).toEqual([fix!.id, explain!.id].sort());
  expect(report.after.tasks.find((p) => p.task === fix!.id)?.failed, `the diverged pair counts as a failed pair: ${shown(report.after)}`).toBe(true);
  expect(report.after.tasks.find((p) => p.task === explain!.id)?.failed, shown(report.after)).toBe(false);
  expect(report.runs.find((r) => r.task === fix!.id && r.side === 'change')?.ok, shown(report.runs)).toBe(false);
  expect(GUIDE.includes('gh pr create'), 'the base side was never told to open a pull request').toBe(false);
}, 300_000);
